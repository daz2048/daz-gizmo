import type { ObservedRequest } from '../browser.ts';
import type { RawResponse } from '../capture.ts';
import { hostKind, isApiHost, type HostConfig } from '../guard.ts';
import { mergeShapes, shapeKey, shapeOf, type Shape } from '../redact.ts';

const PAGINATION_KEY =
  /^(cursor|next|next_?cursor|next_?page|next_?token|next_?url|prev(ious)?|page|page_?token|page_?size|page_?number|limit|offset|has_?more|total|total_?count|total_?pages|count|after|before|per_?page|size)$/i;
const TITLE_KEY = /^(title|name)$/i;
const DECK_HINT_KEY = /card|deck|folder/i;
const CARD_CONTENT_KEY =
  /^(front|back|question|answer|prompt|term|definition|content|body|text|options|choices|blanks|items|pairs|statement)$/i;
const IMAGE_KEY = /image|img|photo|picture|thumb|cover|avatar|media/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif)$/i;
const THIRD_PARTY =
  /google-analytics|googletagmanager|doubleclick|sentry|posthog|segment|mixpanel|amplitude|intercom|hotjar|clarity\.ms|facebook|fullstory|datadog|launchdarkly|stripe|cloudflareinsights/i;
const SAMPLE = 50;

export interface BodyFindings {
  paginationKeys: Set<string>;
  deckLikeArrays: Set<string>;
  cardLikeArrays: Set<string>;
  imageFields: Set<string>;
  imageHosts: Set<string>;
}

const emptyFindings = (): BodyFindings => ({
  paginationKeys: new Set(),
  deckLikeArrays: new Set(),
  cardLikeArrays: new Set(),
  imageFields: new Set(),
  imageHosts: new Set(),
});

function classifyObject(
  element: Record<string, unknown>,
  path: string,
  findings: BodyFindings,
): void {
  const keys = Object.keys(element);
  if (keys.some((k) => TITLE_KEY.test(k)) && keys.some((k) => DECK_HINT_KEY.test(k))) {
    findings.deckLikeArrays.add(path);
  }
  if (keys.filter((k) => CARD_CONTENT_KEY.test(k)).length >= 2) findings.cardLikeArrays.add(path);
}

function imageUrlHost(key: string, value: string, config: HostConfig): string | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (!/^https?:$/.test(url.protocol)) return undefined;
  const imageLike =
    IMAGE_EXT.test(url.pathname) ||
    IMAGE_KEY.test(key) ||
    hostKind(url.hostname, config) === 'media';
  return imageLike ? url.hostname : undefined;
}

/** Records key paths only (never values) that look like pagination, decks, cards or images. */
export function analyzeBody(
  value: unknown,
  config: HostConfig,
  findings: BodyFindings = emptyFindings(),
  path = '$',
  key = '',
): BodyFindings {
  if (Array.isArray(value)) {
    for (const element of value.slice(0, SAMPLE)) {
      if (element && typeof element === 'object' && !Array.isArray(element)) {
        classifyObject(element as Record<string, unknown>, path, findings);
      }
      analyzeBody(element, config, findings, `${path}[]`, key);
    }
  } else if (value && typeof value === 'object') {
    for (const [k, child] of Object.entries(value)) {
      const safe = shapeKey(k);
      if (PAGINATION_KEY.test(k)) findings.paginationKeys.add(`${path}.${safe}`);
      analyzeBody(child, config, findings, `${path}.${safe}`, k);
    }
  } else if (typeof value === 'string') {
    const host = imageUrlHost(key, value, config);
    if (host) {
      findings.imageFields.add(path);
      findings.imageHosts.add(host);
    }
  }
  return findings;
}

export interface EndpointSummary {
  method: string;
  pattern: string;
  count: number;
  statuses: Record<number, number>;
  contentTypes: string[];
  shape: Shape;
  findings: BodyFindings;
}

export interface HostSummary {
  host: string;
  count: number;
  methods: string[];
  patterns: string[];
  likelyThirdParty: boolean;
  isApiHost: boolean;
}

const union = <T>(into: Set<T>, from: Set<T>) => from.forEach((v) => into.add(v));

/** Accumulates what recon sees. Holds shapes and key paths only, never response values. */
export class ReconAggregator {
  private readonly endpointMap = new Map<string, EndpointSummary>();
  private readonly hostMap = new Map<
    string,
    { count: number; methods: Set<string>; patterns: Set<string> }
  >();

  constructor(private readonly config: HostConfig) {}

  /** Returns true when this method+pattern has not been seen before. */
  add(capture: RawResponse): boolean {
    const id = `${capture.method} ${capture.pattern}`;
    const shape = shapeOf(capture.body);
    const found = analyzeBody(capture.body, this.config);
    for (const key of new URL(capture.url, 'https://placeholder.invalid').searchParams.keys()) {
      if (PAGINATION_KEY.test(key)) found.paginationKeys.add(`query:${key}`);
    }
    const existing = this.endpointMap.get(id);
    if (!existing) {
      this.endpointMap.set(id, {
        method: capture.method,
        pattern: capture.pattern,
        count: 1,
        statuses: { [capture.status]: 1 },
        contentTypes: capture.contentType ? [capture.contentType] : [],
        shape,
        findings: found,
      });
      return true;
    }
    existing.count += 1;
    existing.statuses[capture.status] = (existing.statuses[capture.status] ?? 0) + 1;
    if (capture.contentType && !existing.contentTypes.includes(capture.contentType)) {
      existing.contentTypes.push(capture.contentType);
    }
    existing.shape = mergeShapes(existing.shape, shape);
    union(existing.findings.paginationKeys, found.paginationKeys);
    union(existing.findings.deckLikeArrays, found.deckLikeArrays);
    union(existing.findings.cardLikeArrays, found.cardLikeArrays);
    union(existing.findings.imageFields, found.imageFields);
    union(existing.findings.imageHosts, found.imageHosts);
    return false;
  }

  addObserved(observed: ObservedRequest): void {
    const entry = this.hostMap.get(observed.host) ?? {
      count: 0,
      methods: new Set<string>(),
      patterns: new Set<string>(),
    };
    entry.count += 1;
    entry.methods.add(observed.method);
    if (entry.patterns.size < 5) entry.patterns.add(observed.pattern);
    this.hostMap.set(observed.host, entry);
  }

  endpoints(): EndpointSummary[] {
    const key = (e: EndpointSummary) => `${e.pattern} ${e.method}`;
    return [...this.endpointMap.values()].sort((a, b) =>
      key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0,
    );
  }

  hosts(): HostSummary[] {
    return [...this.hostMap.entries()]
      .map(([host, entry]) => ({
        host,
        count: entry.count,
        methods: [...entry.methods].sort(),
        patterns: [...entry.patterns].sort(),
        likelyThirdParty: THIRD_PARTY.test(host),
        isApiHost: isApiHost(host, this.config),
      }))
      .sort((a, b) => b.count - a.count || a.host.localeCompare(b.host));
  }

  /** Hosts worth offering as `apiHosts`: not third-party noise and not already configured. */
  candidateApiHosts(): HostSummary[] {
    return this.hosts().filter((h) => !h.likelyThirdParty && !h.isApiHost);
  }
}
