import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { listDecks } from '../db/repositories/decks.ts';
import { folderPaths, listFolders } from '../db/repositories/folders.ts';
import { useDb } from './DbContext.tsx';
import { ChevronRightIcon } from './icons.tsx';

const SWATCHES = [
  'bg-rose-400',
  'bg-sky-400',
  'bg-amber-400',
  'bg-emerald-400',
  'bg-violet-400',
  'bg-orange-400',
];

/** A stable colour per id, so a deck keeps its swatch between visits. */
export function swatchFor(id: string): string {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return SWATCHES[hash % SWATCHES.length] ?? 'bg-slate-400';
}

interface NodeProps {
  id: string;
  title: string;
  children: ReactNode;
}

/** One collapsed row with a coloured square, like a folder in the Home screen it is modelled on. */
function Node({ id, title, children }: NodeProps) {
  const [open, setOpen] = useState(false);
  const panel = `sidebar-node-${id}`;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 pointer-coarse:py-3 text-left text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <ChevronRightIcon size={14} className={open ? 'rotate-90' : ''} />
        <span aria-hidden="true" className={`size-3.5 shrink-0 rounded-[4px] ${swatchFor(id)}`} />
        <span className="min-w-0 truncate">{title}</span>
      </button>
      {open && (
        <ul id={panel} className="mt-0.5 mb-1 ml-8 space-y-0.5 text-sm">
          {children}
        </ul>
      )}
    </li>
  );
}

const sub =
  'block truncate rounded-md px-2 py-1 pointer-coarse:py-2.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';

/** The "My decks" tree at the bottom of the sidebar: folders and loose decks, collapsed until opened. */
export function SidebarDecks({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation('shell');
  const db = useDb();
  const decks = useLiveQuery(() => listDecks(db), [db]);
  const folders = useLiveQuery(() => listFolders(db), [db]);
  if (!decks || !folders) return null;
  const paths = folderPaths(folders);
  const loose = decks.filter((d) => !d.folderId || !paths.has(d.folderId));
  const rows = [
    ...folders.map((f) => ({ id: f.id, title: paths.get(f.id) ?? f.name, folder: f })),
    ...loose.map((d) => ({ id: d.id, title: d.title, deck: d })),
  ];
  if (rows.length === 0) {
    return <p className="px-2 text-xs text-slate-500 dark:text-slate-400">{t('sidebar.empty')}</p>;
  }
  return (
    <ul className="space-y-0.5">
      {rows.map((row) => (
        <Node key={row.id} id={row.id} title={row.title}>
          {'folder' in row ? (
            decks
              .filter((d) => d.folderId === row.id)
              .map((d) => (
                <li key={d.id}>
                  <Link className={sub} to={`/decks/${d.id}`} onClick={onNavigate}>
                    {d.title}
                  </Link>
                </li>
              ))
          ) : (
            <>
              <li>
                <Link className={sub} to={`/decks/${row.deck.id}`} onClick={onNavigate}>
                  {t('sidebar.open')}
                </Link>
              </li>
              <li>
                <Link className={sub} to={`/study/${row.deck.id}`} onClick={onNavigate}>
                  {t('nav.study')}
                </Link>
              </li>
            </>
          )}
        </Node>
      ))}
    </ul>
  );
}
