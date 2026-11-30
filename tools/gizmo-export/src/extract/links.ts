import { checkRequest, type HostConfig } from '../guard.ts';

/**
 * Absolute, de-duplicated deck links on the allowlisted app host whose URL matches any of the
 * (unanchored) patterns. The list page itself is never returned.
 */
export function collectDeckLinks(
  hrefs: string[],
  baseUrl: string,
  patterns: string[],
  config: HostConfig,
): string[] {
  const regexes = patterns.map((p) => new RegExp(p));
  const self = new URL(baseUrl);
  self.hash = '';
  const seen = new Set<string>([self.toString()]);
  const links: string[] = [];
  for (const href of hrefs) {
    let url: URL;
    try {
      url = new URL(href, baseUrl);
    } catch {
      continue;
    }
    url.hash = '';
    const absolute = url.toString();
    if (seen.has(absolute)) continue;
    if (!checkRequest({ method: 'GET', url: absolute }, config).allowed) continue;
    if (!regexes.some((r) => r.test(absolute))) continue;
    seen.add(absolute);
    links.push(absolute);
  }
  return links;
}

/** Builds a discovered page beneath a canonical deck URL without changing its query or fragment. */
export function deckPageUrl(deckUrl: string, path: string): string {
  const url = new URL(deckUrl);
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${path.replace(/^\/+|\/+$/g, '')}`;
  url.search = '';
  url.hash = '';
  return url.toString();
}

/** Reduces a discovered Gizmo deck subpage back to its canonical `/decks/:id` URL. */
export function canonicalDeckUrl(raw: string): string {
  const url = new URL(raw);
  const match = /^(\/decks\/[^/]+)(?:\/.*)?$/.exec(url.pathname);
  if (match?.[1]) url.pathname = match[1];
  url.search = '';
  url.hash = '';
  return url.toString();
}
