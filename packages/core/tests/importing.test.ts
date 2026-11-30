import { describe, expect, it } from 'vitest';
import {
  ankiToDrafts,
  checkBundleIntegrity,
  clozeToHighlights,
  draftsToBundle,
  highlightsToCloze,
  htmlToMarkdown,
  importId,
  parseBundle,
  parseTextCards,
  readTextTable,
} from '../src/index.ts';

const SHA = 'c'.repeat(64);

describe('htmlToMarkdown', () => {
  it('converts the HTML Anki stores in fields', () => {
    const r = htmlToMarkdown(
      '<div>The <b>mitochondria</b> is the <i>powerhouse</i></div><div>of the&nbsp;cell</div>',
    );
    expect(r.md).toBe('The **mitochondria** is the *powerhouse*\nof the cell');
  });

  it('keeps emphasis markers valid when the tags wrap spaces', () => {
    expect(htmlToMarkdown('a<b> bold </b>b').md).toBe('a **bold** b');
  });

  it('never emits HTML: scripts, handlers and unknown tags are dropped, markup characters escaped', () => {
    const r = htmlToMarkdown(
      '<script>alert(1)</script><span onclick="x()">hi</span> 2*3 &lt;b&gt; snake_case _x_',
    );
    expect(r.md).toBe('hi 2\\*3 \\<b> snake_case \\_x\\_');
    expect(r.md).not.toMatch(/<script|onclick/);
  });

  it('maps MathJax delimiters to dollar math without escaping their content', () => {
    expect(htmlToMarkdown('\\( a_1 * b \\) and \\[x^2\\]').md).toBe('$a_1 * b$ and $$x^2$$');
  });

  it('turns lists, links and images into Markdown and reports what it cannot keep', () => {
    const r = htmlToMarkdown(
      '<ul><li>one</li><li>two<ol><li>deep</li></ol></li></ul><a href="https://e.org/a(b)">link</a>' +
        '<img src="cat.png" alt="a cat"><img src="https://x/y.png">[sound:a.mp3]',
      { image: (src) => (src === 'cat.png' ? SHA : undefined) },
    );
    expect(r.md).toBe(
      `- one\n- two\n  1. deep\n\n[link](https://e.org/a%28b%29)![a cat](media:${SHA})`,
    );
    expect(r).toMatchObject({ images: 1, missingImages: 1, sounds: 1 });
  });

  it('flattens tables to lines and says so', () => {
    const r = htmlToMarkdown(
      '<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>',
    );
    expect(r.md).toBe('a | b\nc | d');
    expect(r.tables).toBe(1);
  });
});

describe('cloze', () => {
  it('maps every number to a highlight and drops hints', () => {
    const r = clozeToHighlights('{{c1::Paris}} is in {{c2::France::country}}.');
    expect(r).toEqual({ md: '==Paris== is in ==France==.', blanks: 2, hints: 1 });
  });

  it('keeps only the outer highlight of a nested cloze', () => {
    expect(clozeToHighlights('{{c1::a {{c2::b}} c}}').md).toBe('==a b c==');
  });

  it('round-trips with the export mapping', () => {
    expect(highlightsToCloze('==Paris== is in ==France==').text).toBe(
      '{{c1::Paris}} is in {{c1::France}}',
    );
  });
});

describe('text tables', () => {
  it('reads Anki text headers, columns and cloze', () => {
    const text = [
      '#separator:tab',
      '#html:true',
      '#guid column:1',
      '#deck column:2',
      '#tags column:5',
      'g1\tLang::French\tBonjour\t<b>Hello</b>\tmarked',
      'g2\tLang\t{{c1::Paris}} is the capital\tExtra\t',
    ].join('\n');
    const { drafts, table } = parseTextCards(text, { defaultDeck: 'file' });
    expect(table.separator).toBe('\t');
    expect(drafts).toEqual([
      {
        key: 'anki:g1',
        deckPath: ['Lang', 'French'],
        starred: true,
        kind: 'qa',
        front: 'Bonjour',
        back: '**Hello**',
      },
      {
        key: 'anki:g2',
        deckPath: ['Lang'],
        starred: false,
        kind: 'fill_blanks',
        front: '==Paris== is the capital\n\nExtra',
        back: '',
      },
    ]);
  });

  it('detects semicolons and a header row, and quoted newlines', () => {
    const { drafts } = parseTextCards('Front;Back\n"a;1";"two\nlines"\nb;2\n', {
      defaultDeck: 'D',
    });
    expect(drafts.map((d) => [d.front, d.back])).toEqual([
      ['a;1', 'two\nlines'],
      ['b', '2'],
    ]);
  });

  it('reads Quizlet-style lines with a custom separator and no header', () => {
    const { drafts, table } = parseTextCards('dog - perro\ncat - gato\n', {
      defaultDeck: 'Spanish',
      separator: ' - ',
    });
    expect(table.header).toBeNull();
    expect(drafts.map((d) => [d.front, d.back, d.deckPath])).toEqual([
      ['dog', 'perro', ['Spanish']],
      ['cat', 'gato', ['Spanish']],
    ]);
  });

  it('lets the caller override the detected columns and skips blank questions', () => {
    const table = readTextTable('x\ta\tb\ny\t\tc\n', {});
    const { drafts, notes } = parseTextCards('x\ta\tb\n\t\tb\n', {
      defaultDeck: 'D',
      columns: { front: 1, back: 2 },
    });
    expect(table.columnCount).toBe(3);
    expect(drafts.map((d) => [d.front, d.back])).toEqual([['a', 'b']]);
    expect(notes.emptyRows).toBe(1);
  });
});

describe('draftsToBundle', () => {
  const drafts = [
    { deckPath: ['Lang', 'French'], kind: 'qa' as const, front: 'a', back: 'b', starred: false },
    { deckPath: ['Lang', 'French'], kind: 'qa' as const, front: 'a', back: 'b', starred: false },
    { deckPath: ['Lang'], kind: 'fill_blanks' as const, front: '==x==', back: '', starred: true },
    {
      deckPath: ['Solo'],
      kind: 'qa' as const,
      front: `![](media:${SHA})`,
      back: '',
      starred: false,
    },
  ];

  it('builds a valid bundle with folders, decks, positions and used media only', () => {
    const bundle = draftsToBundle(drafts, {
      now: 1000,
      media: [
        { id: SHA, mime: 'image/png', size: 3, dataBase64: 'AAAA' },
        { id: 'd'.repeat(64), mime: 'image/png', size: 3 },
      ],
    });
    expect(parseBundle(bundle).ok).toBe(true);
    expect(checkBundleIntegrity(bundle).errors).toEqual([]);
    expect(bundle.folders.map((f) => f.name)).toEqual(['Lang']);
    expect(bundle.decks.map((d) => [d.title, d.folderId ? 'in folder' : 'top'])).toEqual([
      ['Lang', 'in folder'],
      ['French', 'in folder'],
      ['Solo', 'top'],
    ]);
    expect(bundle.cards).toHaveLength(4);
    expect(bundle.schedule).toEqual([]);
    expect(bundle.media.map((m) => m.id)).toEqual([SHA]);
  });

  it('gives the same ids on a second run and tells repeated cards apart', () => {
    const a = draftsToBundle(drafts, { now: 1 });
    const b = draftsToBundle(drafts, { now: 2 });
    expect(a.cards.map((c) => c.id)).toEqual(b.cards.map((c) => c.id));
    expect(new Set(a.cards.map((c) => c.id)).size).toBe(4);
    expect(importId('card', 'x')).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });
});

describe('ankiToDrafts', () => {
  const collection = {
    decks: { '1': 'Default', '2': 'Bio::Cells' },
    models: {
      m1: { name: 'Basic', cloze: false, fields: ['Front', 'Back'], templates: 1 },
      m2: {
        name: 'Basic (and reversed card)',
        cloze: false,
        fields: ['Front', 'Back'],
        templates: 2,
      },
      m3: { name: 'Cloze', cloze: true, fields: ['Text', 'Back Extra'], templates: 1 },
      m4: { name: 'Fancy', cloze: false, fields: ['A', 'B', 'C'], templates: 1 },
      m5: { name: 'Image Occlusion', cloze: true, fields: ['Occlusion', 'Image'], templates: 1 },
    },
    notes: [
      {
        guid: 'a',
        modelId: 'm1',
        fields: ['<b>Q</b><img src="1.png">', 'A'],
        tags: 'marked',
        deckId: '2',
      },
      { guid: 'b', modelId: 'm2', fields: ['F', 'B'], tags: '', deckId: '2' },
      { guid: 'c', modelId: 'm3', fields: ['{{c1::x}} y', ''], tags: '', deckId: '1' },
      { guid: 'd', modelId: 'm4', fields: ['1', '2', '3'], tags: '', deckId: '1' },
      { guid: 'e', modelId: 'm5', fields: ['{{c1::mask}}', 'img'], tags: '', deckId: '1' },
    ],
  };

  it('maps basic and cloze notes, skips the rest by name, and keys cards by guid', () => {
    const { drafts, notes } = ankiToDrafts(collection, {
      image: (s) => (s === '1.png' ? SHA : undefined),
    });
    expect(drafts.map((d) => [d.key, d.kind, d.deckPath.join('::'), d.starred])).toEqual([
      ['anki:a', 'qa', 'Bio::Cells', true],
      ['anki:b', 'qa', 'Bio::Cells', false],
      ['anki:c', 'fill_blanks', 'Default', false],
    ]);
    expect(drafts[0]?.front).toBe(`**Q**![](media:${SHA})`);
    expect(notes.skippedNoteTypes).toEqual({ Fancy: 1, 'Image Occlusion': 1 });
    expect(notes.reversedOneWay).toBe(1);
  });
});
