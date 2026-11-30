/**
 * Regenerates synthetic-bundle.json: made-up facts only, no real Gizmo content.
 *   npx tsx apps/web/e2e/fixtures/generate-fixture.ts && npx prettier --write apps/web/e2e/fixtures
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyBundle, parseBundle, checkBundleIntegrity, type Card } from '@julia-studyfox/core';

const T = Date.UTC(2026, 0, 1);
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
);
const pngId = createHash('sha256').update(PNG_1X1).digest('hex');
const missingId = createHash('sha256')
  .update('synthetic image whose bytes are not bundled')
  .digest('hex');

const bundle = emptyBundle('gizmo', T);
const origin = (id: string) => ({
  origin: { source: 'gizmo' as const, gizmoId: `syn-${id}`, scrapedAt: T },
});
const base = (id: string, deckId: string, position: number) => ({
  id: `card-${id}`,
  deckId,
  position,
  starred: false,
  createdAt: T,
  updatedAt: T,
  ...origin(id),
});

bundle.folders.push({
  id: 'folder-syn',
  name: 'Synthetic',
  position: 0,
  createdAt: T,
  updatedAt: T,
});
for (const [id, title, folderId] of [
  ['alpha', 'Alpha facts', 'folder-syn'],
  ['beta', 'Beta blanks', 'folder-syn'],
  ['zeta', 'Zeta mixed types', undefined],
] as const) {
  bundle.decks.push({
    id: `deck-${id}`,
    title,
    description: `Synthetic deck ${id}`,
    ...(folderId ? { folderId } : {}),
    createdAt: T,
    updatedAt: T,
    ...origin(`deck-${id}`),
  });
}

const nouns = [
  'quillon',
  'brambex',
  'tarnova',
  'velmora',
  'kestrin',
  'dorvane',
  'sylphic',
  'mordant',
  'ostrava',
  'pellucid',
  'fandrel',
  'gossamer',
];
const cards: Card[] = [];
nouns.forEach((noun, i) =>
  cards.push({
    ...base(`alpha-${i}`, 'deck-alpha', i),
    type: 'qa',
    content: {
      question: { md: `Alpha fact ${i + 1}: which word names item ${i + 1}?` },
      answer: { md: `Item ${i + 1} is called ==${noun}==` },
    },
  }),
);
const pairs = [
  ['harlow', 'embercrest'],
  ['juniper', 'stonebrook'],
  ['wexley', 'moonfall'],
  ['thornby', 'ashgrove'],
  ['calder', 'frostmere'],
  ['bexhill', 'sunhaven'],
  ['rowan', 'greywater'],
  ['elmsworth', 'copperfield'],
];
pairs.forEach(([a, b], i) =>
  cards.push({
    ...base(`beta-${i}`, 'deck-beta', i),
    type: 'fill_blanks',
    content: {
      text: { md: `Beta fact ${i + 1}: the town of ==${a}== lies beside ==${b}== lake.` },
    },
  }),
);

const rich = (md: string) => ({ md });
cards.push(
  {
    ...base('zeta-0', 'deck-zeta', 0),
    type: 'multi_select',
    content: {
      question: rich('Zeta multi-select: which of these are synthetic colours?'),
      options: [
        { text: rich('Glimmer'), correct: true },
        { text: rich('Dustwhite'), correct: true },
        { text: rich('Table'), correct: false },
      ],
    },
  },
  {
    ...base('zeta-1', 'deck-zeta', 1),
    type: 'order_items',
    content: {
      prompt: rich('Zeta order: sort the synthetic stages'),
      items: [rich('First'), rich('Second'), rich('Third')],
    },
  },
  {
    ...base('zeta-2', 'deck-zeta', 2),
    type: 'match_pairs',
    content: {
      prompt: rich('Zeta match: pair the synthetic things'),
      pairs: [
        { left: rich('Alpha'), right: rich('One') },
        { left: rich('Beta'), right: rich('Two') },
      ],
    },
  },
  {
    ...base('zeta-3', 'deck-zeta', 3),
    type: 'true_false',
    content: { statement: rich('Zeta true or false: synthetic cards are made up'), answer: true },
  },
  {
    ...base('zeta-4', 'deck-zeta', 4),
    type: 'image_question',
    content: {
      mediaId: missingId,
      caption: rich('Zeta image: name the shape'),
      labels: [{ id: 'l1', x: 0.1, y: 0.1, w: 0.3, h: 0.3, text: 'Square' }],
    },
  },
  {
    ...base('zeta-5', 'deck-zeta', 5),
    type: 'qa',
    content: {
      question: rich(`Zeta picture: what does this show? ![](media:${pngId})`),
      answer: rich('A single pixel'),
    },
  },
  {
    ...base('zeta-6', 'deck-zeta', 6),
    type: 'qa',
    content: {
      question: rich('Zeta plain: a card without any highlights'),
      answer: rich('Studied as a flashcard'),
    },
  },
  {
    ...base('zeta-7', 'deck-zeta', 7),
    type: 'qa',
    content: {
      question: rich('Zeta maths: what is $x^2$ when $x = 3$?'),
      answer: rich('It is ==nine== ($9$)'),
    },
  },
  {
    ...base('zeta-8', 'deck-zeta', 8),
    type: 'fill_blanks',
    content: { text: rich('Zeta blanks: **bold** text with a ==hiddenword== inside') },
  },
  {
    ...base('zeta-9', 'deck-zeta', 9),
    type: 'true_false',
    content: { statement: rich('Zeta true or false: this one is false'), answer: false },
  },
);

bundle.cards = cards;
bundle.media.push(
  { id: pngId, mime: 'image/png', size: PNG_1X1.length, dataBase64: PNG_1X1.toString('base64') },
  { id: missingId, mime: 'image/png', size: 1234 },
);

const parsed = parseBundle(bundle);
if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
const report = checkBundleIntegrity(parsed.value);
if (report.errors.length || report.warnings.length) throw new Error(JSON.stringify(report));

const out = join(dirname(fileURLToPath(import.meta.url)), 'synthetic-bundle.json');
writeFileSync(out, `${JSON.stringify(bundle, null, 1)}\n`);
console.log(`${out}: ${cards.length} cards`);
