import type { Card, ExportBundle, ReviewLog, Schedule } from '@julia-studyfox/core';
import { emptyBundle } from '@julia-studyfox/core';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { AppDb } from '../src/db/dexie.ts';
import { base64ToBytes, readBlob, sha256Hex } from '../src/lib/binary.ts';

export const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
export const DAY = 86_400_000;

const opened: AppDb[] = [];
let counter = 0;

export function freshDb(): AppDb {
  const db = new AppDb(`test-${Date.now()}-${counter++}`);
  opened.push(db);
  return db;
}

// Vitest runs afterEach hooks newest first, so this runs before setup.ts's cleanup: unmount first, so no component
// is still reading a database while it is deleted.
afterEach(async () => {
  cleanup();
  for (const db of opened.splice(0)) await db.delete();
});

export const PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

export async function pngMedia() {
  const bytes = base64ToBytes(PNG_B64);
  return { id: await sha256Hex(bytes), mime: 'image/png', size: bytes.length, dataBase64: PNG_B64 };
}

const base = { position: 0, starred: false, createdAt: NOW, updatedAt: NOW } as const;

export function qaCard(
  id: string,
  deckId: string,
  q: string,
  a?: string,
  extra: Partial<Card> = {},
): Card {
  return {
    ...base,
    id,
    deckId,
    type: 'qa',
    content: { question: { md: q }, ...(a ? { answer: { md: a } } : {}) },
    ...extra,
  } as Card;
}

export function fillCard(
  id: string,
  deckId: string,
  text: string,
  extra: Partial<Card> = {},
): Card {
  return {
    ...base,
    id,
    deckId,
    type: 'fill_blanks',
    content: { text: { md: text } },
    ...extra,
  } as Card;
}

export function schedule(cardId: string, extra: Partial<Schedule> = {}): Schedule {
  return {
    cardId,
    due: NOW + DAY,
    state: 2,
    stability: 4,
    stabilityFast: 2,
    difficulty: 5,
    scheduledDays: 4,
    learningStep: 0,
    reps: 2,
    lapses: 0,
    lastReview: NOW - 3 * DAY,
    ...extra,
  };
}

export function reviewLog(
  id: string,
  cardId: string,
  deckId: string,
  extra: Partial<ReviewLog> = {},
): ReviewLog {
  return {
    id,
    cardId,
    deckId,
    rating: 3,
    state: 0,
    reviewedAt: NOW - DAY,
    due: NOW + DAY,
    scheduledDays: 4,
    stability: 4,
    difficulty: 5,
    questionKind: 'typing',
    correct: true,
    durationMs: 1200,
    ...extra,
  };
}

/** A gizmo-style bundle: nested folders, two decks, all seven card types, history and an image. */
export async function makeBundle(): Promise<ExportBundle> {
  const png = await pngMedia();
  const b = emptyBundle('gizmo', NOW);
  b.folders.push(
    { id: 'f1', name: 'Science', position: 0, createdAt: NOW, updatedAt: NOW },
    { id: 'f2', parentId: 'f1', name: 'Biology', position: 1, createdAt: NOW, updatedAt: NOW },
  );
  b.decks.push(
    {
      id: 'd1',
      folderId: 'f2',
      title: 'Cells',
      createdAt: NOW,
      updatedAt: NOW,
      origin: { source: 'gizmo', gizmoId: 'g-d1' },
    },
    {
      id: 'd2',
      title: 'Misc',
      createdAt: NOW,
      updatedAt: NOW,
      origin: { source: 'gizmo', gizmoId: 'g-d2' },
    },
  );
  const origin = (n: string) => ({ origin: { source: 'gizmo' as const, gizmoId: `g-${n}` } });
  b.cards.push(
    qaCard(
      'c1',
      'd1',
      'Powerhouse of the cell?',
      'The ==mitochondria== makes ==ATP==',
      origin('c1'),
    ),
    fillCard('c2', 'd1', 'The ==nucleus== holds ==DNA==', origin('c2')),
    qaCard('c3', 'd1', `Diagram ![](media:${png.id})`, 'It shows a ==cell==', origin('c3')),
    {
      ...base,
      id: 'c4',
      deckId: 'd2',
      type: 'multi_select',
      content: {
        question: { md: 'Which are organelles?' },
        options: [
          { text: { md: 'Ribosome' }, correct: true },
          { text: { md: 'Table' }, correct: false },
        ],
      },
      ...origin('c4'),
    },
    {
      ...base,
      id: 'c5',
      deckId: 'd2',
      type: 'order_items',
      content: {
        prompt: { md: 'Order the phases' },
        items: [{ md: 'Prophase' }, { md: 'Metaphase' }],
      },
      ...origin('c5'),
    },
    {
      ...base,
      id: 'c6',
      deckId: 'd2',
      type: 'match_pairs',
      content: { pairs: [{ left: { md: 'DNA' }, right: { md: 'Nucleus' } }] },
      ...origin('c6'),
    },
    {
      ...base,
      id: 'c7',
      deckId: 'd2',
      type: 'true_false',
      content: { statement: { md: 'Cells are tiny' }, answer: true },
      ...origin('c7'),
    },
    {
      ...base,
      id: 'c8',
      deckId: 'd2',
      type: 'image_question',
      content: {
        mediaId: png.id,
        labels: [{ id: 'l1', x: 0.1, y: 0.1, w: 0.2, h: 0.2, text: 'Nucleus' }],
      },
      ...origin('c8'),
    },
  );
  b.media.push(png);
  b.schedule.push(schedule('c1'), schedule('c2', { state: 1, due: NOW - 1000 }));
  b.reviewLogs.push(
    reviewLog('r1', 'c1', 'd1'),
    reviewLog('r2', 'c2', 'd1', { reviewedAt: NOW - 2 * DAY }),
  );
  return b;
}

/** Table contents in a comparable form: sorted by key, blobs reduced to size and type. */
export async function dumpDb(db: AppDb) {
  const sorted = <T>(rows: T[], key: (r: T) => string) =>
    rows.sort((a, b) => key(a).localeCompare(key(b)));
  const media = await db.media.toArray();
  return {
    folders: sorted(await db.folders.toArray(), (r) => r.id),
    decks: sorted(await db.decks.toArray(), (r) => r.id),
    cards: sorted(await db.cards.toArray(), (r) => r.id),
    schedule: sorted(await db.schedule.toArray(), (r) => r.cardId),
    reviewLogs: sorted(await db.reviewLogs.toArray(), (r) => r.id),
    deletions: sorted(await db.deletions.toArray(), (r) => `${r.kind}:${r.id}`),
    media: sorted(
      await Promise.all(
        media.map(async ({ blob, ...rest }) => ({
          ...rest,
          blob: blob ? { size: (await readBlob(blob)).byteLength, type: rest.mime } : null,
        })),
      ),
      (r) => r.id,
    ),
  };
}
