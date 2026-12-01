import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebounced } from '../../lib/hooks.ts';

const TYPING_PAUSE_MS = 200;

/** The address of a search: `/search?q=…`, narrowed to one deck and what is beneath it with `&in=`. */
export function searchPath(query: string, scope?: string): string {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (scope) params.set('in', scope);
  const text = params.toString();
  return text ? `/search?${text}` : '/search';
}

/**
 * The text of a search box, kept in the address (`?q=`) so a reload or a shared link shows the same results. The box
 * follows what is typed, the address follows the box after a short pause, and a link or Back that changes the address
 * changes the box. Other parts of the address, such as `?in=`, are left as they are.
 */
export function useSearchQuery() {
  const [params, setParams] = useSearchParams();
  const fromAddress = params.get('q') ?? '';
  const [input, setInput] = useState(fromAddress);
  const query = useDebounced(input, TYPING_PAUSE_MS).trim();
  // The last text this hook put in the address or read from it, to tell its own writes from outside changes.
  const known = useRef(fromAddress);
  // The typed words this hook last acted on: only a change of those writes the address. `setParams` is a new
  // function whenever the address changes, which must not make the old words overwrite what just arrived.
  const acted = useRef(query);

  useEffect(() => {
    if (fromAddress === known.current) return;
    known.current = fromAddress;
    setInput(fromAddress);
  }, [fromAddress]);

  useEffect(() => {
    if (query === acted.current) return;
    acted.current = query;
    if (query === known.current) return;
    known.current = query;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (query) next.set('q', query);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [query, setParams]);

  return { input, setInput, query };
}
