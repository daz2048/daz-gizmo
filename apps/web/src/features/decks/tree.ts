import type { DeckCounts } from '../../db/repositories/counts.ts';
import type { DeckRow, FolderRow } from '../../db/types.ts';
import type { Retention } from '../stats/stats.ts';

export interface FolderNode {
  kind: 'folder';
  id: string;
  title: string;
  folder: FolderRow;
  /** The deck that holds this folder's own cards (an imported Gizmo deck with cards and subdecks). */
  ownDeck?: DeckRow;
  /** Subfolders and decks in Gizmo's order. */
  children: TreeNode[];
}

export interface DeckNode {
  kind: 'deck';
  id: string;
  title: string;
  deck: DeckRow;
}

export type TreeNode = FolderNode | DeckNode;

export interface DeckTree {
  roots: TreeNode[];
  folders: Map<string, FolderNode>;
  /** Every deck in reading order: a folder's own cards first, then its subdecks. */
  orderedDecks: DeckRow[];
}

interface Sortable {
  position?: number | undefined;
  title: string;
}

/** Imported items keep Gizmo's order; items without a position follow, by title. */
export function compareByPosition(a: Sortable, b: Sortable): number {
  const pa = a.position ?? Number.POSITIVE_INFINITY;
  const pb = b.position ?? Number.POSITIVE_INFINITY;
  return pa !== pb ? pa - pb : a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
}

const isOwnDeck = (deck: DeckRow, folder: FolderRow) =>
  deck.folderId === folder.id &&
  deck.origin !== undefined &&
  deck.origin.gizmoId === folder.origin?.gizmoId;

/** Folders and decks as one tree, each level in Gizmo's order. Archived decks should be left out by the caller. */
export function buildDeckTree(folders: readonly FolderRow[], decks: readonly DeckRow[]): DeckTree {
  const nodes = new Map<string, FolderNode>(
    folders.map((folder) => [
      folder.id,
      { kind: 'folder', id: folder.id, title: folder.name, folder, children: [] },
    ]),
  );
  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.folder.parentId ? nodes.get(node.folder.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  for (const deck of decks) {
    const folder = deck.folderId ? nodes.get(deck.folderId) : undefined;
    if (folder && !folder.ownDeck && isOwnDeck(deck, folder.folder)) {
      folder.ownDeck = deck;
      continue;
    }
    (folder ? folder.children : roots).push({
      kind: 'deck',
      id: deck.id,
      title: deck.title,
      deck,
    });
  }

  const position = (node: TreeNode) =>
    node.kind === 'folder' ? node.folder.position : node.deck.position;
  const sort = (list: TreeNode[]) =>
    list.sort((a, b) =>
      compareByPosition(
        { position: position(a), title: a.title },
        { position: position(b), title: b.title },
      ),
    );

  // A parent loop would leave folders unreachable from the roots; show them at the top level instead.
  const reached = new Set<string>();
  const visit = (list: TreeNode[]) => {
    sort(list);
    for (const node of list) {
      if (node.kind !== 'folder' || reached.has(node.id)) continue;
      reached.add(node.id);
      visit(node.children);
    }
  };
  visit(roots);
  const stranded = [...nodes.values()].filter((node) => !reached.has(node.id));
  if (stranded.length > 0) {
    for (const node of stranded) {
      for (const other of nodes.values()) {
        other.children = other.children.filter((child) => child !== node);
      }
    }
    roots.push(...stranded);
    visit(roots);
  }

  const orderedDecks: DeckRow[] = [];
  const collect = (list: readonly TreeNode[]) => {
    for (const node of list) {
      if (node.kind === 'deck') orderedDecks.push(node.deck);
      else {
        if (node.ownDeck) orderedDecks.push(node.ownDeck);
        collect(node.children);
      }
    }
  };
  collect(roots);
  return { roots, folders: nodes, orderedDecks };
}

/** Decks in a node's subtree, in reading order. */
export function decksUnder(node: TreeNode): DeckRow[] {
  if (node.kind === 'deck') return [node.deck];
  return [...(node.ownDeck ? [node.ownDeck] : []), ...node.children.flatMap(decksUnder)];
}

/** Card counts summed over a node's subtree. */
export function countsUnder(
  node: TreeNode,
  counts: ReadonlyMap<string, DeckCounts> | undefined,
): DeckCounts {
  const out: DeckCounts = { total: 0, due: 0, unseen: 0 };
  for (const deck of decksUnder(node)) {
    const c = counts?.get(deck.id);
    if (!c) continue;
    out.total += c.total;
    out.due += c.due;
    out.unseen += c.unseen;
  }
  return out;
}

/** Reviews and retained reviews summed over a node's subtree; `rate` is null until one has been reviewed. */
export function retentionUnder(
  node: TreeNode,
  retention: ReadonlyMap<string, Retention> | undefined,
): Retention {
  const out: Retention = { reviews: 0, retained: 0, rate: null };
  for (const deck of decksUnder(node)) {
    const r = retention?.get(deck.id);
    if (!r) continue;
    out.reviews += r.reviews;
    out.retained += r.retained;
  }
  if (out.reviews > 0) out.rate = out.retained / out.reviews;
  return out;
}

/** The folders from the top level down to `folderId`, inclusive. */
export function folderTrail(
  folders: ReadonlyMap<string, FolderNode>,
  folderId: string | undefined,
): FolderRow[] {
  const trail: FolderRow[] = [];
  const seen = new Set<string>();
  for (
    let current = folderId ? folders.get(folderId) : undefined;
    current && !seen.has(current.id);
    current = current.folder.parentId ? folders.get(current.folder.parentId) : undefined
  ) {
    seen.add(current.id);
    trail.unshift(current.folder);
  }
  return trail;
}

export const nodePath = (node: TreeNode): string =>
  node.kind === 'folder' ? `/folders/${node.id}` : `/decks/${node.id}`;

export const studyPath = (node: TreeNode): string =>
  node.kind === 'folder' ? `/study/folder/${node.id}` : `/study/${node.id}`;
