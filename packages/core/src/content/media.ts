const MEDIA_REF = /!\[([^\]]*)\]\(media:([a-f0-9]{64})\)/g;

export function mediaRef(id: string, alt = ''): string {
  return `![${alt}](media:${id})`;
}

export function extractMediaIds(md: string): string[] {
  return [...md.matchAll(MEDIA_REF)].map((m) => m[2] as string);
}

/** Rewrites each media reference, e.g. to a blob URL for rendering. */
export function replaceMediaRefs(md: string, fn: (id: string, alt: string) => string): string {
  return md.replace(MEDIA_REF, (_m, alt: string, id: string) => fn(id, alt));
}
