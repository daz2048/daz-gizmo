import { parseHighlights, replaceMediaRefs } from '@julia-studyfox/core';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { i18n } from '../../i18n/index.ts';

/** One line of text from card Markdown: images become a placeholder, line breaks " · ", emphasis markers go. */
export function flatten(md: string): string {
  return replaceMediaRefs(md, () => i18n.t('cards:snippet.image'))
    .replace(/\*\*|__|`/g, '')
    .replace(/\s*\n+\s*/g, ' · ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Cheap plain-text rendering of card Markdown for long lists: highlights stay visible, nothing is parsed. */
export function snippetSegments(md: string, max: number) {
  const flat = flatten(md);
  const out: ReturnType<typeof parseHighlights> = [];
  let used = 0;
  for (const seg of parseHighlights(flat)) {
    if (used >= max) break;
    const room = max - used;
    const text = seg.text.length > room ? `${seg.text.slice(0, room).trimEnd()}…` : seg.text;
    out.push({ ...seg, text });
    used += seg.text.length;
  }
  return out;
}

export function HighlightedSnippet({ md, max = 160 }: { md: string; max?: number }) {
  const { t } = useTranslation('cards');
  const segments = snippetSegments(md, max);
  if (segments.length === 0) return <span className="text-slate-400">{t('snippet.empty')}</span>;
  return (
    <>
      {segments.map((seg, i) => (
        <Fragment key={i}>
          {seg.kind === 'highlight' ? (
            <mark className="rounded bg-green-500/30 px-0.5 text-inherit">{seg.text}</mark>
          ) : (
            seg.text
          )}
        </Fragment>
      ))}
    </>
  );
}
