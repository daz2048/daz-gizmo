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
