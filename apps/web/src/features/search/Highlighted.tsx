import { Fragment } from 'react';
import { highlightSegments } from './searchText.ts';

/** Text with the matched words in `<mark>`. It is React text, never HTML, so card content cannot inject markup. */
export function Highlighted({ text, terms }: { text: string; terms: readonly string[] }) {
  return (
    <>
      {highlightSegments(text, terms).map((seg, i) => (
        <Fragment key={i}>
          {seg.match ? (
            <mark className="rounded bg-amber-300/60 px-0.5 text-inherit dark:bg-amber-500/40">
              {seg.text}
            </mark>
          ) : (
            seg.text
          )}
        </Fragment>
      ))}
    </>
  );
}
