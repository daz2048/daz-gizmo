import { mediaRef, type Card } from '@julia-studyfox/core';
import { MD_IMAGE, URL_IN_TEXT, isImageUrl, mediaKey } from '../media/collect.ts';
import type { MediaEntry } from '../media/download.ts';
import type { HostConfig } from '../guard.ts';

export interface RewriteDeps {
  resolve: (url: string) => MediaEntry | undefined;
  config: HostConfig;
  /** Receives the media key of every image URL that has no downloaded file. */
  missing: Set<string>;
}

/** Replaces image URLs in Markdown with `![alt](media:<sha256>)` when the file was downloaded. */
export function rewriteMarkdownMedia(md: string, deps: RewriteDeps): string {
  const withMarkdownImages = md.replace(MD_IMAGE, (whole, alt: string, url: string) => {
    const entry = deps.resolve(url);
    if (entry) return mediaRef(entry.sha256, alt);
    deps.missing.add(mediaKey(url));
    return whole;
  });
  return withMarkdownImages.replace(
    new RegExp(`(?<!\\]\\()${URL_IN_TEXT.source}`, 'g'),
    (raw: string) => {
      const url = raw.replace(/[.,;:!?]+$/, '');
      if (!isImageUrl(url, deps.config)) return raw;
      const entry = deps.resolve(url);
      if (!entry) {
        deps.missing.add(mediaKey(url));
        return raw;
      }
      return mediaRef(entry.sha256) + raw.slice(url.length);
    },
  );
}

function mapMarkdown(value: unknown, fn: (md: string) => string): unknown {
  if (Array.isArray(value)) return value.map((item) => mapMarkdown(item, fn));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        key === 'md' && typeof child === 'string' ? fn(child) : mapMarkdown(child, fn),
      ]),
    );
  }
  return value;
}

/** Rewrites every Rich `md` field of a card's content. */
export function rewriteCardMedia(card: Card, deps: RewriteDeps): Card {
  return {
    ...card,
    content: mapMarkdown(card.content, (md) => rewriteMarkdownMedia(md, deps)),
  } as Card;
}
