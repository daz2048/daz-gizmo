import { describe, expect, it } from 'vitest';
import {
  notesToAnkiText,
  notesToCsv,
  parseTextCards,
  planAnkiExport,
  stripMediaRefs,
  htmlToMarkdown,
  type Deck,
  type Folder,
} from '../src/index.ts';
import { NOW, SHA_A, fill, match, multiSelect, order, qa, trueFalse } from './fixtures.ts';

const folder = (id: string, name: string, parentId?: string): Folder => ({
  id,
  name,
  position: 0,
  createdAt: NOW,
  updatedAt: NOW,
  ...(parentId ? { parentId } : {}),
});
const deck = (id: string, title: string, folderId?: string, extra: Partial<Deck> = {}): Deck => ({
  id,
  title,
  createdAt: NOW,
  updatedAt: NOW,
  ...(folderId ? { folderId } : {}),
  ...extra,
});

const folders = [folder('f1', 'Science'), folder('f2', 'Bio', 'f1')];
const decks = [
  deck('d1', 'Cells', 'f2'),
  deck('d2', 'Misc'),
  deck('d3', 'Old', undefined, { archivedAt: NOW }),
];

describe('planAnkiExport', () => {
  const cards = [
    { ...qa('c1', 'd1', 'Q?', 'The ==answer=='), starred: true },
    fill('c2', 'd1', 'The ==mitochondria== makes ==ATP=='),
    fill('c3', 'd1', 'No blanks here'),
    trueFalse('c4', 'd2', 'Water is wet', true),
    multiSelect('c5', 'd2', 'Pick', [
      ['a', true],
      ['b', false],
    ]),
    order('c6', 'd2', 'Sort', ['one', 'two', 'three']),
    match('c7', 'd2', [['a', '1']]),
    qa('c8', 'd3', 'archived'),
  ];

  it('maps Q&A and blanks cleanly, degrades the rest to Basic notes and says so', () => {
    const plan = planAnkiExport({ folders, decks, cards });
    expect(plan.archivedDecks).toBe(1);
    const byId = Object.fromEntries(plan.notes.map((n) => [n.guid, n]));
    expect(byId['c1']).toMatchObject({
      cloze: false,
      starred: true,
      deckPath: ['Science', 'Bio', 'Cells'],
    });
    expect(byId['c2']).toMatchObject({
      cloze: true,
      front: 'The {{c1::mitochondria}} makes {{c1::ATP}}',
    });
    expect(byId['c3']).toMatchObject({ cloze: false, front: 'No blanks here' });
    expect(byId['c4']).toMatchObject({ cloze: false, back: 'True' });
    expect(byId['c5']?.back).toBe('A. a');
    expect(byId['c6']?.back).toBe('1. one\n2. two\n3. three');
    expect(byId['c6']?.front).not.toContain('- one\n- two\n- three');
    expect(byId['c8']).toBeUndefined();
    expect(plan.degraded).toEqual({
      true_false: 1,
      multi_select: 1,
      order_items: 1,
      match_pairs: 1,
    });
  });

  it('limits to chosen decks and keeps a folder own-deck as the folder path', () => {
    const own = [
      folder('f9', 'Spanish'),
      deck('d9', 'Spanish', 'f9', { origin: { source: 'gizmo', gizmoId: 'x' } }),
    ];
    const withOrigin = { ...own[0], origin: { source: 'gizmo' as const, gizmoId: 'x' } } as Folder;
    const plan = planAnkiExport(
      {
        folders: [withOrigin],
        decks: [own[1] as Deck, ...decks],
        cards: [qa('s1', 'd9', 'hola'), ...cards],
      },
      { deckIds: new Set(['d9']) },
    );
    expect(plan.notes.map((n) => n.deckPath)).toEqual([['Spanish']]);
  });
});

describe('text writers', () => {
  const notes = planAnkiExport({
    folders,
    decks,
    cards: [qa('c1', 'd1', 'Say "hi"\nthere', 'a\tb'), fill('c2', 'd2', 'It is ==x==')],
  }).notes;

  it('writes Anki text with headers, quoting and a guid column, and reads it back', () => {
    const text = notesToAnkiText(notes, (md) => md);
    expect(text.startsWith('#separator:tab\n#html:true\n#guid column:1\n')).toBe(true);
    const { drafts } = parseTextCards(text, { defaultDeck: 'x', html: false });
    expect(drafts.map((d) => [d.key, d.kind, d.front, d.back])).toEqual([
      ['anki:c2', 'fill_blanks', 'It is ==x==', ''],
      ['anki:c1', 'qa', 'Say "hi"\nthere', 'a\tb'],
    ]);
  });

  it('writes CSV with a header and BOM that reads back with the same columns', () => {
    const csv = notesToCsv(notes, stripMediaRefs);
    expect(csv.startsWith('\uFEFFfront,back,deck,tags,guid\r\n')).toBe(true);
    const { drafts, table } = parseTextCards(csv, { defaultDeck: 'x' });
    expect(table.separator).toBe(',');
    expect(drafts.map((d) => d.deckPath.join('::'))).toEqual(['Misc', 'Science::Bio::Cells']);
  });

  it('drops image references from text formats and marks an image-only question', () => {
    expect(stripMediaRefs(`a ![x](media:${SHA_A}) b`)).toBe('a  b');
    const only = planAnkiExport({
      folders,
      decks,
      cards: [qa('c1', 'd1', `![](media:${SHA_A})`, 'cat')],
    }).notes;
    expect(notesToCsv(only, stripMediaRefs)).toContain('(image),cat');
  });
});

describe('highlights survive HTML', () => {
  it('reads <mark> back as a highlight', () => {
    expect(htmlToMarkdown('The <mark class="hl">key</mark> word').md).toBe('The ==key== word');
  });
});
