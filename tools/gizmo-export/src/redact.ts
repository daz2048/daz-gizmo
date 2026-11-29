export const REDACTED = '[REDACTED]';

const HEADER_NAME = /token|secret|auth|session|key|cookie/i;
const QUERY_KEY =
  /token|secret|password|passwd|auth|cookie|session|key|signature|credential|jwt|googleaccessid|^expires$|^sig$|^policy$|^x-amz-|^x-goog-/i;
// `author` is ordinary card/deck metadata, so `auth` is only a secret when not followed by `or`.
const BODY_KEY =
  /token|secret|password|passwd|auth(?!or)|cookie|session|email|signature|credential/i;
const JWT_VALUE = /^eyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]*$/;
const BEARER_VALUE = /^Bearer\s+\S+/i;

export function redactHeaders(
  headers: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    const lower = name.toLowerCase();
    out[lower] = HEADER_NAME.test(lower)
      ? REDACTED
      : Array.isArray(value)
        ? value.join(', ')
        : value;
  }
  return out;
}

function decodeKey(key: string): string {
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
}

export const isSensitiveQueryKey = (key: string): boolean => QUERY_KEY.test(decodeKey(key));

/** Drops fragment and userinfo, and blanks the value of every sensitive query parameter. */
export function redactUrl(raw: string): string {
  const withoutFragment = raw.split('#')[0] ?? '';
  const qIndex = withoutFragment.indexOf('?');
  const base = (qIndex === -1 ? withoutFragment : withoutFragment.slice(0, qIndex)).replace(
    /^([a-z][a-z0-9+.-]*:\/\/)[^/?@]*@/i,
    '$1',
  );
  if (qIndex === -1) return base;
  const query = withoutFragment
    .slice(qIndex + 1)
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf('=');
      const key = eq === -1 ? pair : pair.slice(0, eq);
      return isSensitiveQueryKey(key) ? `${key}=${REDACTED}` : pair;
    });
  return query.length ? `${base}?${query.join('&')}` : base;
}

/** Deep copy of parsed JSON with secret-looking keys and token-looking values blanked. */
export function redactJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactJson);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      out[key] = BODY_KEY.test(key) ? REDACTED : redactJson(child);
    }
    return out;
  }
  if (typeof value === 'string' && (JWT_VALUE.test(value) || BEARER_VALUE.test(value))) {
    return REDACTED;
  }
  return value;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LONG_HEX = /^[0-9a-f]{16,}$/i;
const NUMERIC = /^\d+$/;
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/i;
const OPAQUE = /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9_-]{16,}$/;

export function isIdLike(segment: string): boolean {
  return (
    UUID.test(segment) ||
    LONG_HEX.test(segment) ||
    NUMERIC.test(segment) ||
    ULID.test(segment) ||
    OPAQUE.test(segment)
  );
}

function patternSegment(segment: string): string {
  if (isIdLike(segment)) return ':id';
  const dot = segment.lastIndexOf('.');
  if (
    dot > 0 &&
    isIdLike(segment.slice(0, dot)) &&
    /^[A-Za-z0-9]{2,5}$/.test(segment.slice(dot + 1))
  ) {
    return `:id${segment.slice(dot)}`;
  }
  return segment;
}

/** `host/path/:id/cards?cursor&limit`: ids replaced, only query KEYS kept, never values. */
export function urlPattern(raw: string): string {
  const absolute = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
  let url: URL;
  try {
    url = new URL(raw, 'http://relative.invalid');
  } catch {
    return '(unparseable)';
  }
  const path = url.pathname
    .split('/')
    .map((segment) => (segment ? patternSegment(decodeKey(segment)) : segment))
    .join('/');
  const keys = [...new Set([...url.searchParams.keys()])].sort();
  const host = absolute ? url.host : '';
  return `${host}${path}${keys.length ? `?${keys.join('&')}` : ''}`;
}

/** Type skeleton of JSON: strings, numbers and ids are never included. */
export type Shape = string | Shape[] | { [key: string]: Shape };

const MAX_SHAPE_DEPTH = 12;
const SAFE_KEY = /^[A-Za-z_$][\w$-]{0,39}$/;

function stringKind(value: string): string {
  if (/^https?:\/\/\S+$/i.test(value)) return 'string(url)';
  if (UUID.test(value)) return 'string(uuid)';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return 'string(datetime)';
  return 'string';
}

/** Keeps ordinary identifier-like keys; ids, sentences and other data-as-keys become `<key>`. */
export function shapeKey(key: string): string {
  return SAFE_KEY.test(key) && !isIdLike(key) ? key : '<key>';
}

const unionOf = (a: string, b: string): string =>
  [...new Set([...a.split('|'), ...b.split('|')])].sort().join('|');

const isObjectShape = (s: Shape): s is { [key: string]: Shape } =>
  typeof s === 'object' && !Array.isArray(s);

const kindOf = (s: Shape): string =>
  typeof s === 'string' ? s : Array.isArray(s) ? 'array' : 'object';

const bareKey = (key: string): string => (key.endsWith('?') ? key.slice(0, -1) : key);

export function mergeShapes(a: Shape, b: Shape): Shape {
  if (typeof a === 'string' && typeof b === 'string') return a === b ? a : unionOf(a, b);
  if (Array.isArray(a) && Array.isArray(b)) {
    const [first] = a;
    const [second] = b;
    if (first === undefined) return b;
    if (second === undefined) return a;
    return [mergeShapes(first, second)];
  }
  if (isObjectShape(a) && isObjectShape(b)) {
    const out: Record<string, Shape> = {};
    const bases = [...new Set([...Object.keys(a), ...Object.keys(b)].map(bareKey))].sort();
    for (const base of bases) {
      const keyA = base in a ? base : `${base}?` in a ? `${base}?` : undefined;
      const keyB = base in b ? base : `${base}?` in b ? `${base}?` : undefined;
      const shapeA = keyA === undefined ? undefined : a[keyA];
      const shapeB = keyB === undefined ? undefined : b[keyB];
      const optional =
        keyA === undefined || keyB === undefined || keyA.endsWith('?') || keyB.endsWith('?');
      const merged =
        shapeA !== undefined && shapeB !== undefined
          ? mergeShapes(shapeA, shapeB)
          : (shapeA ?? shapeB ?? 'null');
      out[optional ? `${base}?` : base] = merged;
    }
    return out;
  }
  return unionOf(kindOf(a), kindOf(b));
}

export function shapeOf(value: unknown, depth = 0): Shape {
  if (value === null) return 'null';
  if (depth >= MAX_SHAPE_DEPTH) return '…';
  if (Array.isArray(value)) {
    return value.length === 0
      ? []
      : [value.map((item) => shapeOf(item, depth + 1)).reduce(mergeShapes)];
  }
  switch (typeof value) {
    case 'object': {
      const out: Record<string, Shape> = {};
      for (const [rawKey, child] of Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) {
        const key = shapeKey(rawKey);
        const shape = shapeOf(child, depth + 1);
        out[key] = key in out ? mergeShapes(out[key] as Shape, shape) : shape;
      }
      return out;
    }
    case 'string':
      return stringKind(value);
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    default:
      return 'unknown';
  }
}

const LEAK_PATTERNS: [string, RegExp][] = [
  ['uuid', /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i],
  ['jwt', /eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/],
  ['email', /[\w.+-]+@[\w-]+\.[\w.-]+/],
  ['bearer-token', /bearer\s+[\w.~+/=-]{8,}/i],
  ['long-hex', /\b[0-9a-f]{24,}\b/i],
  ['long-token', /[A-Za-z0-9_-]{40,}/],
];

/** Last-resort check run over text bound for tracked files; returns the kinds of leak found. */
export function scanForLeaks(text: string): string[] {
  return LEAK_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
}

/** For error messages and logs: URLs are redacted and bearer/JWT-looking strings blanked. */
export function scrubText(text: string): string {
  return text
    .replace(/https?:\/\/[^\s"'<>]+/g, (url) => redactUrl(url))
    .replace(/bearer\s+[\w.~+/=-]+/gi, `Bearer ${REDACTED}`)
    .replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, REDACTED);
}
