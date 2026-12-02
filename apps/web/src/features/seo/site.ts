export const PUBLIC_SITE_ORIGIN = 'https://daz2048.github.io';
export const PUBLIC_REPOSITORY_URL = 'https://github.com/daz2048/studyfox';

export function siteUrl(base: string, path = ''): string {
  const root = new URL(base, PUBLIC_SITE_ORIGIN);
  return new URL(path, root).href;
}
