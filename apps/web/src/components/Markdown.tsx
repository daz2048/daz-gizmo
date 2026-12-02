import { memo, useEffect, useMemo, useRef } from 'react';
import { i18n } from '../i18n/index.ts';
import { toBlob } from '../lib/binary.ts';
import { renderMarkdown } from '../lib/markdown.ts';
import { useDb } from './DbContext.tsx';

export interface MarkdownProps {
  md: string;
  className?: string;
}

/**
 * Renders sanitised card Markdown. Stored images arrive as placeholders and are pointed at object
 * URLs made from the media table here, then revoked again when the content changes or unmounts.
 */
export const Markdown = memo(function Markdown({ md, className = '' }: MarkdownProps) {
  const db = useDb();
  const html = useMemo(() => renderMarkdown(md), [md]);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const images = [
      ...(root.current?.querySelectorAll<HTMLImageElement>('img[data-media-id]') ?? []),
    ];
    if (images.length === 0) return;
    const urls: string[] = [];
    let cancelled = false;
    void (async () => {
      for (const img of images) {
        // A failed read (for example the database closing during a wipe or restore) shows as a missing image.
        const row = await db.media.get(img.dataset['mediaId'] ?? '').catch(() => undefined);
        if (cancelled) return;
        if (row?.blob) {
          const url = URL.createObjectURL(toBlob(row.blob, row.mime));
          urls.push(url);
          img.src = url;
        } else {
          img.alt = img.alt
            ? i18n.t('common:imageNotLoadedNamed', { alt: img.alt })
            : i18n.t('common:imageNotLoaded');
          img.classList.add('md-missing');
        }
      }
    })();
    return () => {
      cancelled = true;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [html, db]);

  return (
    <div ref={root} className={`md ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
  );
});
