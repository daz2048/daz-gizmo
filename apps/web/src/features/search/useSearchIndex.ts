import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useDb } from '../../components/DbContext.tsx';
import type { AppDb } from '../../db/dexie.ts';
import {
  getSearchIndex,
  searchIndexVersion,
  subscribeSearchIndex,
  type SearchIndex,
} from './searchIndex.ts';

const never = () => undefined;

/**
 * The search index for this screen, or `undefined` while the first one is built. It is replaced when a card, deck or
 * folder changes (in any tab), and the previous one is kept in the meantime so results do not blink away. Pass
 * `false` while nothing is being searched: nothing is watched or built then.
 */
export function useSearchIndex(enabled = true): SearchIndex | undefined {
  const db = useDb();
  const subscribe = useCallback(
    (notify: () => void) => (enabled ? subscribeSearchIndex(db, notify) : never),
    [db, enabled],
  );
  const version = useSyncExternalStore(subscribe, () => searchIndexVersion(db));
  const [current, setCurrent] = useState<{ db: AppDb; index: SearchIndex }>();
  const [failure, setFailure] = useState<unknown>();

  useEffect(() => {
    if (!enabled) return;
    // A build that finishes after a newer one was asked for must not replace it.
    let stale = false;
    getSearchIndex(db).then(
      (index) => {
        if (!stale) setCurrent({ db, index });
      },
      (error: unknown) => {
        if (!stale) setFailure(error);
      },
    );
    return () => {
      stale = true;
    };
  }, [db, enabled, version]);

  // Shown by the page's error boundary; a search that cannot read the data must not pass for "no results".
  if (failure) throw failure;
  return current?.db === db ? current.index : undefined;
}
