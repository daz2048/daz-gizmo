import { stripHighlights } from '@julia-studyfox/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useDb } from '../../components/DbContext.tsx';
import { listDecks } from '../../db/repositories/decks.ts';
import { listFolders } from '../../db/repositories/folders.ts';
import { currentLocale, i18n } from '../../i18n/index.ts';
import { HOUR_MS, MINUTE_MS } from '../../lib/time.ts';
import { flatten } from '../cards/HighlightedSnippet.tsx';
import { buildDeckTree, decksUnder, type DeckTree, type TreeNode } from '../decks/tree.ts';

export function formatPercent(n: number | null): string {
  if (n === null) return '–';
  return new Intl.NumberFormat(currentLocale(), {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(n);
}

/** `<1 min`, `12 min`, `1 h 5 min`. */
export function formatDuration(ms: number): string {
  if (ms < MINUTE_MS) return i18n.t('history:duration.lessThanMinute');
  const minutes = Math.round(ms / MINUTE_MS);
  if (ms < HOUR_MS || minutes < 60) return i18n.t('history:duration.minutes', { count: minutes });
  return i18n.t('history:duration.hoursMinutes', {
    hours: Math.floor(minutes / 60),
    minutes: minutes % 60,
  });
}

export function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString(currentLocale(), { timeStyle: 'short' });
}

/** A day key as a readable date, with Today and Yesterday spelled out. */
export function formatDay(day: string, today?: string, yesterday?: string): string {
  if (day === today) return i18n.t('history:day.today');
  if (day === yesterday) return i18n.t('history:day.yesterday');
  return new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: 'full',
    timeZone: 'UTC',
  }).format(Date.parse(`${day}T00:00:00Z`));
}

export interface DeckDirectory {
  tree: DeckTree;
  /** A deck's title, or "Deleted deck" for one that is gone; its answers stay in history. */
  title: (deckId: string) => string;
}

export function useDeckDirectory(): DeckDirectory | undefined {
  const db = useDb();
  const data = useLiveQuery(
    async () => ({ folders: await listFolders(db), decks: await listDecks(db) }),
    [db],
  );
  return useMemo(() => {
    if (!data) return undefined;
    const titles = new Map(data.decks.map((d) => [d.id, d.title]));
    return {
      tree: buildDeckTree(data.folders, data.decks),
      title: (deckId) => titles.get(deckId) ?? i18n.t('history:deleted.deck'),
    };
  }, [data]);
}

/** The deck filter value: a deck id, `folder:<id>` for a folder with its subdecks, or empty for every deck. */
export function deckFilterIds(tree: DeckTree, value: string | null): Set<string> | null {
  if (!value) return null;
  if (value.startsWith('folder:')) {
    const folder = tree.folders.get(value.slice('folder:'.length));
    return new Set(folder ? decksUnder(folder).map((d) => d.id) : []);
  }
  return new Set([value]);
}

export interface DeckOption {
  value: string;
  label: string;
  depth: number;
}

/** Folders and decks in tree order, for the deck picker. */
export function deckOptions(tree: DeckTree): DeckOption[] {
  const out: DeckOption[] = [];
  const walk = (node: TreeNode, depth: number) => {
    if (node.kind === 'deck') {
      out.push({ value: node.id, label: node.title, depth });
      return;
    }
    out.push({
      value: `folder:${node.id}`,
      label: i18n.t('history:filters.folderOption', { title: node.title }),
      depth,
    });
    for (const child of node.children) walk(child, depth + 1);
  };
  for (const root of tree.roots) walk(root, 0);
  return out;
}

/** A short plain-text name for a card, for screen-reader labels. */
export const cardLabel = (md: string): string => flatten(stripHighlights(md)).slice(0, 40);
