import type { Card, Deck, ExportBundle, Folder } from '@julia-studyfox/core';
import type { RawResponse } from '../../capture.ts';
import type { SnapshotSourceRecord } from '../../imports/snapshot.ts';
import { redactUrl, shapeOf } from '../../redact.ts';
import { buildCard, buildDeck, buildFolder, type CardDraft } from './build.ts';
import type { GizmoMapper, MapContext, UnmappedItem } from './types.ts';

type JsonObject = Record<string, unknown>;

/** One Gizmo deck as seen in deck bodies; `childIds` keeps the order of the parent's `child_decks`. */
export interface DeckRecord {
  id: string;
  name: string;
  description?: string;
  parentId?: string;
  pathIds: string[];
  pathNames: string[];
  childIds: string[];
  directCards?: number;
  totalCards?: number;
  createdAt?: number;
  updatedAt?: number;
  archived: boolean;
  position: number;
}

interface SeenCard {
  value: JsonObject;
  endpoint: string;
  path: string;
  position: number;
}

const objectOf = (value: unknown): JsonObject | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : undefined;

const stringOf = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const numberOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const idOf = (value: unknown): string | undefined => {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
};

const dateOf = (value: unknown): number | undefined => {
  if (typeof value !== 'string') return undefined;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
};

const childArray = (value: JsonObject): unknown[] => {
  const direct = value['child_decks'];
  if (Array.isArray(direct)) return direct;
  const camel = value['childDecks'];
  return Array.isArray(camel) ? camel : [];
};

const arrayStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.flatMap((item) => idOf(item) ?? []) : [];

function deckId(value: JsonObject): string | undefined {
  return idOf(value['deck_id'] ?? value['deckId']);
}

function deckName(value: JsonObject): string | undefined {
  const name = stringOf(value['name'] ?? value['title']);
  return name?.length ? name : undefined;
}

function asDeckRecord(
  value: unknown,
  position: number,
  fallbackParentId?: string,
): DeckRecord | undefined {
  const object = objectOf(value);
  if (!object) return undefined;
  const wrapped = objectOf(object['deck']) ?? object;
  const id = deckId(wrapped);
  const name = deckName(wrapped);
  if (!id || !name) return undefined;
  const parentId = idOf(wrapped['parent_deck_id'] ?? wrapped['parentDeckId']) ?? fallbackParentId;
  const pathIds = arrayStrings(wrapped['parent_deck_id_path'] ?? wrapped['parentDeckIdPath']);
  const pathNames = Array.isArray(wrapped['parent_deck_path'])
    ? wrapped['parent_deck_path'].flatMap((item) => stringOf(item) ?? [])
    : Array.isArray(wrapped['parentDeckPath'])
      ? wrapped['parentDeckPath'].flatMap((item) => stringOf(item) ?? [])
      : [];
  return {
    id,
    name,
    ...(stringOf(wrapped['description'])
      ? { description: stringOf(wrapped['description']) as string }
      : {}),
    ...(parentId ? { parentId } : {}),
    pathIds,
    pathNames,
    childIds: [],
    ...(numberOf(wrapped['direct_num_cards'] ?? wrapped['cardAttributeCount']) !== undefined
      ? {
          directCards: numberOf(
            wrapped['direct_num_cards'] ?? wrapped['cardAttributeCount'],
          ) as number,
        }
      : {}),
    ...(numberOf(wrapped['total_num_cards'] ?? wrapped['cardCount']) !== undefined
      ? {
          totalCards: numberOf(wrapped['total_num_cards'] ?? wrapped['cardCount']) as number,
        }
      : {}),
    ...(dateOf(wrapped['created_on'] ?? wrapped['createdAt']) !== undefined
      ? { createdAt: dateOf(wrapped['created_on'] ?? wrapped['createdAt']) as number }
      : {}),
    ...(dateOf(wrapped['updated_at'] ?? wrapped['last_added_to'] ?? wrapped['updatedAt']) !==
    undefined
      ? {
          updatedAt: dateOf(
            wrapped['updated_at'] ?? wrapped['last_added_to'] ?? wrapped['updatedAt'],
          ) as number,
        }
      : {}),
    archived: wrapped['archived'] === true || wrapped['active'] === false,
    position,
  };
}

function mergeDeck(existing: DeckRecord, incoming: DeckRecord): void {
  if (!existing.name) existing.name = incoming.name;
  if (incoming.description && !existing.description) existing.description = incoming.description;
  if (incoming.parentId && !existing.parentId) existing.parentId = incoming.parentId;
  if (incoming.pathIds.length > existing.pathIds.length) existing.pathIds = incoming.pathIds;
  if (incoming.pathNames.length > existing.pathNames.length)
    existing.pathNames = incoming.pathNames;
  if (incoming.directCards !== undefined) existing.directCards = incoming.directCards;
  if (incoming.totalCards !== undefined) existing.totalCards = incoming.totalCards;
  if (incoming.createdAt !== undefined) existing.createdAt = incoming.createdAt;
  if (incoming.updatedAt !== undefined) existing.updatedAt = incoming.updatedAt;
  existing.archived ||= incoming.archived;
  existing.childIds = [...new Set([...existing.childIds, ...incoming.childIds])];
}

function visitDeckValue(
  value: unknown,
  decks: Map<string, DeckRecord>,
  position: number,
  fallbackParentId?: string,
): void {
  const object = objectOf(value);
  if (!object) return;
  const record = asDeckRecord(object, position, fallbackParentId);
  if (!record) return;
  const children = childArray(objectOf(object['deck']) ?? object);
  record.childIds = children.flatMap((child) => deckId(objectOf(child) ?? {}) ?? []);
  const existing = decks.get(record.id);
  if (existing) mergeDeck(existing, record);
  else decks.set(record.id, record);
  children.forEach((child, index) => visitDeckValue(child, decks, index, record.id));
}

function visitDeckBodies(value: unknown, decks: Map<string, DeckRecord>): void {
  const object = objectOf(value);
  if (!object) return;
  if (deckId(objectOf(object['deck']) ?? object)) visitDeckValue(object, decks, decks.size);
  for (const key of ['items', 'pages'] as const) {
    const list = object[key];
    if (!Array.isArray(list)) continue;
    list.forEach((item) => visitDeckBodies(item, decks));
  }
}

function ensurePathAncestors(decks: Map<string, DeckRecord>): void {
  for (const record of [...decks.values()]) {
    const length = Math.min(record.pathIds.length, record.pathNames.length);
    for (let index = 0; index < length; index++) {
      const id = record.pathIds[index] as string;
      const name = record.pathNames[index] as string;
      const previousId = index > 0 ? record.pathIds[index - 1] : undefined;
      const next = decks.get(id);
      if (next) {
        next.name ||= name;
        if (previousId && !next.parentId) next.parentId = previousId;
        continue;
      }
      decks.set(id, {
        id,
        name,
        ...(previousId ? { parentId: previousId } : {}),
        pathIds: record.pathIds.slice(0, index),
        pathNames: record.pathNames.slice(0, index),
        childIds: [],
        archived: false,
        position: 0,
      });
    }
  }
  for (const record of decks.values()) {
    if (!record.parentId) continue;
    const parent = decks.get(record.parentId);
    if (parent && !parent.childIds.includes(record.id)) parent.childIds.push(record.id);
  }
}

function collectDecks(responses: readonly RawResponse[]): Map<string, DeckRecord> {
  return deckTreeFromBodies(responses.map((response) => response.body));
}

/** Gizmo's deck tree from deck bodies: captured responses, or the deck objects of a source snapshot. */
export function deckTreeFromBodies(bodies: readonly unknown[]): Map<string, DeckRecord> {
  const decks = new Map<string, DeckRecord>();
  for (const body of bodies) visitDeckBodies(body, decks);
  ensurePathAncestors(decks);
  return decks;
}

/**
 * Gizmo's own order: each deck's place in its parent's `child_decks`. Roots follow `rootOrder` when
 * given, then the order they were first seen.
 */
function gizmoPositions(
  decks: ReadonlyMap<string, DeckRecord>,
  rootOrder: readonly string[] = [],
): Map<string, number> {
  const out = new Map<string, number>();
  const rootRank = (record: DeckRecord) => {
    const index = rootOrder.indexOf(record.id);
    return index >= 0 ? index : rootOrder.length + record.position;
  };
  [...decks.values()]
    .filter((record) => !record.parentId || !decks.has(record.parentId))
    .sort((a, b) => rootRank(a) - rootRank(b))
    .forEach((record, index) => out.set(record.id, index));
  for (const record of decks.values()) {
    const parent = record.parentId ? decks.get(record.parentId) : undefined;
    if (!parent) continue;
    const index = parent.childIds.indexOf(record.id);
    out.set(record.id, index >= 0 ? index : parent.childIds.length);
  }
  return out;
}

/**
 * Puts folders and decks in Gizmo's order and adds the empty subdecks Gizmo still lists (a deck with
 * no cards and no subdecks, inside a known folder). A deck that holds a folder's own cards (same Gizmo
 * id as the folder) has no position: the app shows it as that folder's card list, not as a subdeck.
 */
export function applyDeckStructure(
  bundle: Pick<ExportBundle, 'folders' | 'decks'>,
  tree: ReadonlyMap<string, DeckRecord>,
  ctx: Pick<MapContext, 'scrapedAt'>,
  rootOrder?: readonly string[],
): { folders: Folder[]; decks: Deck[] } {
  const positions = gizmoPositions(tree, rootOrder);
  const folderGizmoIds = new Set(bundle.folders.flatMap((f) => f.origin?.gizmoId ?? []));
  const deckGizmoIds = new Set(bundle.decks.flatMap((d) => d.origin?.gizmoId ?? []));
  const placed = <T extends { origin?: { gizmoId: string } | undefined }>(item: T) => {
    const gizmoId = item.origin?.gizmoId;
    return gizmoId !== undefined ? positions.get(gizmoId) : undefined;
  };

  const folders = bundle.folders.map((folder) => {
    const position = placed(folder);
    return position === undefined ? folder : { ...folder, position };
  });
  const decks = bundle.decks.map((deck): Deck => {
    const gizmoId = deck.origin?.gizmoId;
    const rest: Deck = { ...deck };
    delete rest.position;
    if (gizmoId && folderGizmoIds.has(gizmoId)) return rest;
    const position = placed(deck);
    return position === undefined ? deck : { ...rest, position };
  });
  for (const record of tree.values()) {
    if (record.childIds.length > 0 || record.archived) continue;
    if (!record.parentId || !folderGizmoIds.has(record.parentId)) continue;
    if (deckGizmoIds.has(record.id) || folderGizmoIds.has(record.id)) continue;
    decks.push({
      ...buildDeck(ctx, {
        gizmoId: record.id,
        title: record.name,
        ...(record.description ? { description: record.description } : {}),
        folderGizmoId: record.parentId,
        ...(record.createdAt !== undefined ? { createdAt: record.createdAt } : {}),
        ...(record.updatedAt !== undefined ? { updatedAt: record.updatedAt } : {}),
      }),
      position: positions.get(record.id) ?? 0,
    });
  }
  return { folders, decks };
}

function cardObjects(
  value: unknown,
  endpoint: string,
  path: string,
  inheritedOffset = 0,
): SeenCard[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      cardObjects(item, endpoint, `${path}[${index}]`, inheritedOffset),
    );
  }
  const object = objectOf(value);
  if (!object) return [];
  const cards = object['cards'];
  if (Array.isArray(cards)) {
    const offset = numberOf(object['offset']) ?? inheritedOffset;
    return cards.flatMap((card, index) => {
      const item = objectOf(card);
      return item && idOf(item['card_id'])
        ? [{ value: item, endpoint, path: `${path}.cards[${index}]`, position: offset + index }]
        : [];
    });
  }
  return (
    (object['pages'] as unknown[] | undefined)?.flatMap((page, index) =>
      cardObjects(page, endpoint, `${path}.pages[${index}]`, inheritedOffset),
    ) ?? []
  );
}

function collectCards(responses: readonly RawResponse[]): Map<string, SeenCard> {
  const cards = new Map<string, SeenCard>();
  for (const response of responses) {
    for (const card of cardObjects(response.body, response.pattern, '$')) {
      const id = idOf(card.value['card_id']);
      if (id && !cards.has(id)) cards.set(id, card);
    }
  }
  return cards;
}

const OMITTED_DECK_ACCOUNT_KEYS = /(^|_)(owner|user)(_|$)|permission_id|email|userId/i;

function publicSourceValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(publicSourceValue);
  const object = objectOf(value);
  if (!object) return value;
  return Object.fromEntries(
    Object.entries(object)
      .filter(([key]) => !OMITTED_DECK_ACCOUNT_KEYS.test(key))
      .map(([key, child]) => [key, publicSourceValue(child)]),
  );
}

function collectDeckSources(
  value: unknown,
  endpoint: string,
  out: Map<string, SnapshotSourceRecord>,
): void {
  const object = objectOf(value);
  if (!object) return;
  const wrapped = objectOf(object['deck']) ?? object;
  const record = asDeckRecord(wrapped, out.size);
  if (record) {
    const rootGizmoId = record.pathIds[0] ?? record.id;
    out.set(record.id, {
      kind: 'deck',
      gizmoId: record.id,
      rootGizmoId,
      ...(record.parentId ? { parentGizmoId: record.parentId } : {}),
      endpoint,
      ...(dateOf(wrapped['updated_at'] ?? wrapped['last_added_to']) !== undefined
        ? {
            sourceUpdatedAt: stringOf(wrapped['updated_at'] ?? wrapped['last_added_to']) as string,
          }
        : {}),
      value: publicSourceValue(wrapped),
    });
    for (const child of childArray(wrapped)) collectDeckSources(child, endpoint, out);
  }
  for (const key of ['items', 'pages'] as const) {
    const list = object[key];
    if (Array.isArray(list)) {
      for (const item of list) collectDeckSources(item, endpoint, out);
    }
  }
}

function rootIdForDeck(decks: ReadonlyMap<string, DeckRecord>, id: string): string {
  const direct = decks.get(id);
  if (!direct) return id;
  if (direct.pathIds[0]) return direct.pathIds[0];
  let current = direct;
  const seen = new Set<string>();
  while (current.parentId && !seen.has(current.id)) {
    seen.add(current.id);
    const parent = decks.get(current.parentId);
    if (!parent) break;
    current = parent;
  }
  return current.id;
}

function deckIdFromUrl(raw: string): string | undefined {
  try {
    const path = new URL(raw).pathname;
    return /\/decks\/(?:v1\/)?(\d+)/.exec(path)?.[1];
  } catch {
    return undefined;
  }
}

function isMaterialResponse(response: RawResponse): boolean {
  return (
    /(?:notes|imports|files|lessons?)/i.test(response.pattern) ||
    /\/materials\/(?:notes|imports|files|lessons?)/i.test(response.url)
  );
}

/** Lossless deck-owned JSON values used by the dated source snapshot, without account metadata. */
export function snapshotRecordsFromResponses(
  responses: readonly RawResponse[],
): SnapshotSourceRecord[] {
  const decks = collectDecks(responses);
  const deckSources = new Map<string, SnapshotSourceRecord>();
  for (const response of responses) {
    collectDeckSources(response.body, response.pattern, deckSources);
  }
  const cards = collectCards(responses);
  const records = [...deckSources.values()];
  for (const [id, card] of cards) {
    const parentGizmoId = idOf(card.value['deck_id']);
    if (!parentGizmoId) continue;
    records.push({
      kind: 'card',
      gizmoId: id,
      rootGizmoId: rootIdForDeck(decks, parentGizmoId),
      parentGizmoId,
      endpoint: card.endpoint,
      ...(stringOf(card.value['updated_at'])
        ? { sourceUpdatedAt: card.value['updated_at'] as string }
        : {}),
      value: publicSourceValue(card.value),
    });
  }
  for (const response of responses) {
    if (!isMaterialResponse(response)) continue;
    const deckGizmoId =
      deckIdFromUrl(response.url) ??
      idOf(
        objectOf(response.body)?.['deck_id'] ??
          objectOf(response.body)?.['deckId'] ??
          objectOf(response.body)?.['root_deck_id'],
      );
    if (!deckGizmoId) continue;
    records.push({
      kind: 'material',
      gizmoId: redactUrl(response.url),
      rootGizmoId: rootIdForDeck(decks, deckGizmoId),
      parentGizmoId: deckGizmoId,
      endpoint: response.pattern,
      value: publicSourceValue(response.body),
    });
  }
  const byKey = new Map(records.map((record) => [`${record.kind}:${record.gizmoId}`, record]));
  return [...byKey.values()];
}

function highlightedBack(back: string, segments: JsonObject | undefined): string {
  return back.replace(
    /\[([^\]]*)\]\(#segment-([^)]+)\)/g,
    (_whole, label: string, segmentId: string) => {
      const options = segments?.[segmentId];
      const correct = Array.isArray(options)
        ? options.find(
            (item) =>
              objectOf(item)?.['type'] === 'correct' &&
              stringOf(objectOf(item)?.['state']) !== 'INACTIVE',
          )
        : undefined;
      const correctValue = stringOf(objectOf(correct)?.['value']);
      return `==${correctValue ?? label}==`;
    },
  );
}

function imageUrls(card: JsonObject): string[] {
  const urls = new Set<string>();
  const direct = stringOf(card['image_url']);
  if (direct) urls.add(direct);
  const all = card['image_urls'];
  if (Array.isArray(all)) {
    for (const value of all) {
      const object = objectOf(value);
      const url = stringOf(value) ?? stringOf(object?.['url'] ?? object?.['image_url']);
      if (url) urls.add(url);
    }
  }
  return [...urls];
}

function appendImages(markdown: string, urls: string[]): string {
  const images = urls.map((url) => `![card image](${url})`).join('\n');
  return [markdown, images].filter(Boolean).join('\n\n');
}

function parseJsonString(value: unknown): unknown {
  if (typeof value !== 'string' || !value.trim()) return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function optionText(value: unknown): string | undefined {
  const object = objectOf(value);
  return (
    stringOf(object?.['text']) ??
    stringOf(object?.['value']) ??
    stringOf(object?.['answer']) ??
    stringOf(value)
  );
}

function optionCorrect(value: unknown): boolean {
  const object = objectOf(value);
  if (object?.['correct'] === true) return true;
  return object?.['type'] === 'correct' || object?.['state'] === 'correct';
}

function parseOptions(value: unknown): { text: string; correct: boolean }[] {
  const parsed = parseJsonString(value);
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((option) => {
    const text = optionText(option);
    return text ? [{ text, correct: optionCorrect(option) }] : [];
  });
}

function cardDraft(
  card: JsonObject,
): { draft: CardDraft; text: { question: string; answer?: string } } | undefined {
  const source = objectOf(card['question_source']);
  const question = objectOf(source?.['question']);
  const prompt = objectOf(question?.['prompt']);
  const statement = stringOf(card['statement']);
  const fallbackLines = statement?.replace(/\u2028/g, '\n').split('\n') ?? [];
  const front = stringOf(prompt?.['front']) ?? fallbackLines[0]?.trim();
  const rawBack =
    stringOf(prompt?.['back']) ??
    (fallbackLines.length > 1 ? fallbackLines.slice(1).join('\n').trim() : undefined);
  const answer = rawBack ? highlightedBack(rawBack, objectOf(question?.['segments'])) : rawBack;
  if (!front && !answer && !statement) return undefined;

  const questionText = appendImages(front ?? statement ?? '', imageUrls(card));
  const answerText = answer ? appendImages(answer, []) : undefined;
  const format = stringOf(question?.['question_format'])?.toUpperCase() ?? '';
  const options = parseOptions(question?.['answer_options']);
  const text = {
    question: questionText,
    ...(answerText ? { answer: answerText } : {}),
  };

  if ((format.includes('MULTI') || format.includes('SELECT')) && options.length > 0) {
    return {
      draft: {
        type: 'multi_select',
        content: {
          question: { md: questionText },
          options: options.map((option) => ({
            text: { md: option.text },
            correct: option.correct,
          })),
        },
      },
      text,
    };
  }

  if ((format.includes('TRUE') && format.includes('FALSE')) || format === 'BOOLEAN') {
    const answerLower = answerText?.trim().toLowerCase();
    if (answerLower === 'true' || answerLower === 'false') {
      return {
        draft: {
          type: 'true_false',
          content: { statement: { md: questionText }, answer: answerLower === 'true' },
        },
        text,
      };
    }
  }

  if ((format.includes('ORDER') || format.includes('SEQUENCE')) && options.length > 0) {
    return {
      draft: {
        type: 'order_items',
        content: { prompt: { md: questionText }, items: options.map((o) => ({ md: o.text })) },
      },
      text,
    };
  }

  if (format.includes('MATCH') && options.length > 0 && options.length % 2 === 0) {
    return {
      draft: {
        type: 'match_pairs',
        content: {
          prompt: { md: questionText },
          pairs: Array.from({ length: options.length / 2 }, (_, index) => ({
            left: { md: options[index * 2]?.text ?? '' },
            right: { md: options[index * 2 + 1]?.text ?? '' },
          })),
        },
      },
      text,
    };
  }

  return {
    draft: {
      type: 'qa',
      content: {
        question: { md: questionText },
        ...(answerText ? { answer: { md: answerText } } : {}),
      },
    },
    text,
  };
}

function pathDepth(record: DeckRecord, decks: ReadonlyMap<string, DeckRecord>): number {
  let depth = 0;
  let parent = record.parentId;
  const seen = new Set<string>();
  while (parent && !seen.has(parent)) {
    seen.add(parent);
    depth++;
    parent = decks.get(parent)?.parentId;
  }
  return depth;
}

function nearestFolder(
  record: DeckRecord,
  decks: ReadonlyMap<string, DeckRecord>,
  folders: ReadonlySet<string>,
): string | undefined {
  let parent = record.parentId;
  const seen = new Set<string>();
  while (parent && !seen.has(parent)) {
    seen.add(parent);
    if (folders.has(parent)) return parent;
    parent = decks.get(parent)?.parentId;
  }
  return undefined;
}

export const gizmoV1Mapper: GizmoMapper = {
  name: 'gizmo-v1',

  detect: (responses) =>
    responses.some((response) => {
      const body = objectOf(response.body);
      if (!body) return false;
      if (deckId(body)) return true;
      if (Array.isArray(body['cards']) && idOf(body['deck_id'])) return true;
      return (
        Array.isArray(body['items']) && body['items'].some((item) => deckId(objectOf(item) ?? {}))
      );
    }),

  map(responses, ctx) {
    const ordered = [...responses].sort((a, b) => a.seq - b.seq);
    const decks = collectDecks(ordered);
    const seenCards = collectCards(ordered);
    const unmapped: UnmappedItem[] = [];
    const folderIds = new Set<string>();
    for (const deck of decks.values()) {
      if (deck.childIds.length > 0) {
        folderIds.add(deck.id);
        for (const ancestor of deck.pathIds) folderIds.add(ancestor);
      }
    }
    for (const card of seenCards.values()) {
      const deckIdValue = idOf(card.value['deck_id']);
      if (deckIdValue && decks.has(deckIdValue)) {
        for (const deckPathId of decks.get(deckIdValue)?.pathIds ?? []) folderIds.add(deckPathId);
      }
    }

    const folders = [...decks.values()]
      .filter((deck) => folderIds.has(deck.id))
      .sort((a, b) => pathDepth(a, decks) - pathDepth(b, decks) || a.position - b.position)
      .map((deck) =>
        buildFolder(ctx, {
          gizmoId: deck.id,
          name: deck.name,
          position: deck.position,
          ...(nearestFolder(deck, decks, folderIds)
            ? { parentGizmoId: nearestFolder(deck, decks, folderIds) as string }
            : {}),
          ...(deck.createdAt !== undefined ? { createdAt: deck.createdAt } : {}),
          ...(deck.updatedAt !== undefined ? { updatedAt: deck.updatedAt } : {}),
        }),
      );

    const directCardCounts = new Map<string, number>();
    for (const card of seenCards.values()) {
      const id = idOf(card.value['deck_id']);
      if (id) directCardCounts.set(id, (directCardCounts.get(id) ?? 0) + 1);
    }
    const directDecks = [...decks.values()].filter(
      (deck) => (directCardCounts.get(deck.id) ?? deck.directCards ?? 0) > 0,
    );
    const builtDecks = directDecks.map((deck) => {
      const folderId = folderIds.has(deck.id) ? deck.id : nearestFolder(deck, decks, folderIds);
      return buildDeck(ctx, {
        gizmoId: deck.id,
        title: deck.name,
        ...(deck.description ? { description: deck.description } : {}),
        ...(folderId ? { folderGizmoId: folderId } : {}),
        ...(deck.createdAt !== undefined ? { createdAt: deck.createdAt } : {}),
        ...(deck.updatedAt !== undefined ? { updatedAt: deck.updatedAt } : {}),
      });
    });

    const liveDeckIds = new Set(directDecks.map((deck) => deck.id));
    const cards: Card[] = [];
    for (const [id, seen] of seenCards) {
      const deckIdValue = idOf(seen.value['deck_id']);
      if (!deckIdValue || !liveDeckIds.has(deckIdValue)) {
        unmapped.push({
          endpoint: seen.endpoint,
          path: seen.path,
          reason: deckIdValue ? `missing deck ${deckIdValue}` : 'card has no deck_id',
          gizmoId: id,
          shape: shapeOf(seen.value),
        });
        continue;
      }
      const mapped = cardDraft(seen.value);
      if (!mapped) {
        unmapped.push({
          endpoint: seen.endpoint,
          path: seen.path,
          reason: 'card has no recoverable question or answer',
          gizmoId: id,
          shape: shapeOf(seen.value),
        });
        continue;
      }
      const createdAt = dateOf(seen.value['created_on']);
      const updatedAt = dateOf(seen.value['updated_at']) ?? createdAt;
      cards.push(
        buildCard(ctx, {
          gizmoId: id,
          deckGizmoId: deckIdValue,
          position: seen.position,
          draft: mapped.draft,
          starred: seen.value['starred'] === true,
          ...(createdAt !== undefined ? { createdAt } : {}),
          ...(updatedAt !== undefined ? { updatedAt } : {}),
        }),
      );
    }
    cards.sort(
      (a, b) =>
        a.deckId.localeCompare(b.deckId) || a.position - b.position || a.id.localeCompare(b.id),
    );

    for (const deck of directDecks) {
      if (deck.archived) {
        const built = builtDecks.find((item) => item.origin?.gizmoId === deck.id);
        if (built) built.archivedAt = deck.updatedAt ?? ctx.scrapedAt;
      }
    }

    const structured = applyDeckStructure({ folders, decks: builtDecks }, decks, ctx);
    return {
      bundle: { folders: structured.folders, decks: structured.decks, cards },
      unmapped,
    };
  },
};
