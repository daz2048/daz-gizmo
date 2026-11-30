import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { listDecks } from '../db/repositories/decks.ts';
import { listFolders } from '../db/repositories/folders.ts';
import { buildDeckTree, type FolderNode } from '../features/decks/tree.ts';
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

function Children({ node, onNavigate }: { node: FolderNode; onNavigate?: () => void }) {
  const { t } = useTranslation('shell');
  return (
    <>
      <li>
        <Link className={sub} to={`/folders/${node.id}`} onClick={onNavigate}>
          {t('sidebar.open')}
        </Link>
      </li>
      {node.children.map((child) =>
        child.kind === 'folder' ? (
          <Node key={child.id} id={child.id} title={child.title}>
            <Children node={child} onNavigate={onNavigate} />
          </Node>
        ) : (
          <li key={child.id}>
            <Link className={sub} to={`/decks/${child.id}`} onClick={onNavigate}>
              {child.title}
            </Link>
          </li>
        ),
      )}
    </>
  );
}

/** The "My decks" tree at the bottom of the sidebar, in Gizmo's order, collapsed until opened. */
export function SidebarDecks({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation('shell');
  const db = useDb();
  const tree = useLiveQuery(
    async () => buildDeckTree(await listFolders(db), await listDecks(db)),
    [db],
  );
  if (!tree) return null;
  if (tree.roots.length === 0) {
    return <p className="px-2 text-xs text-slate-500 dark:text-slate-400">{t('sidebar.empty')}</p>;
  }
  return (
    <ul className="space-y-0.5">
      {tree.roots.map((node) => (
        <Node key={node.id} id={node.id} title={node.title}>
          {node.kind === 'folder' ? (
            <Children node={node} onNavigate={onNavigate} />
          ) : (
            <>
              <li>
                <Link className={sub} to={`/decks/${node.id}`} onClick={onNavigate}>
                  {t('sidebar.open')}
                </Link>
              </li>
              <li>
                <Link className={sub} to={`/study/${node.id}`} onClick={onNavigate}>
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
