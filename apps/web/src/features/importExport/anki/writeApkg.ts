import { zipSync } from 'fflate';
import type { SqlJsStatic } from 'sql.js';
import { exportFront, type ExportNote } from '@julia-studyfox/core';

/** An image file that goes into the package under `name`. */
export interface PackageMedia {
  name: string;
  bytes: Uint8Array;
}

// Fixed ids, so exporting again updates the same note types in Anki instead of adding new ones.
const BASIC_MODEL_ID = 1_732_000_000_001;
const CLOZE_MODEL_ID = 1_732_000_000_002;

const CSS =
  '.card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }\n' +
  'mark { background-color: #fff3a3; }';

const field = (name: string, ord: number) => ({
  name,
  ord,
  font: 'Arial',
  size: 20,
  rtl: false,
  sticky: false,
  media: [],
});

const model = (id: number, name: string, cloze: boolean, mod: number) => ({
  id,
  name,
  type: cloze ? 1 : 0,
  mod,
  usn: -1,
  sortf: 0,
  did: 1,
  tags: [],
  vers: [],
  css: CSS,
  latexPre:
    '\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n',
  latexPost: '\\end{document}',
  flds: cloze ? [field('Text', 0), field('Back Extra', 1)] : [field('Front', 0), field('Back', 1)],
  tmpls: [
    cloze
      ? {
          name: 'Cloze',
          ord: 0,
          qfmt: '{{cloze:Text}}',
          afmt: '{{cloze:Text}}<br>\n{{Back Extra}}',
          bqfmt: '',
          bafmt: '',
          did: null,
        }
      : {
          name: 'Card 1',
          ord: 0,
          qfmt: '{{Front}}',
          afmt: '{{FrontSide}}\n\n<hr id=answer>\n\n{{Back}}',
          bqfmt: '',
          bafmt: '',
          did: null,
        },
  ],
  req: [[0, cloze ? 'any' : 'all', [0]]],
});

const deckEntry = (id: number, name: string, mod: number) => ({
  id,
  name,
  mod,
  usn: -1,
  desc: '',
  dyn: 0,
  conf: 1,
  collapsed: false,
  browserCollapsed: false,
  extendNew: 0,
  extendRev: 0,
  lrnToday: [0, 0],
  newToday: [0, 0],
  revToday: [0, 0],
  timeToday: [0, 0],
});

const DECK_CONFIG = {
  '1': {
    id: 1,
    mod: 0,
    name: 'Default',
    usn: 0,
    maxTaken: 60,
    autoplay: true,
    timer: 0,
    replayq: true,
    dyn: false,
    new: {
      bury: false,
      delays: [1, 10],
      initialFactor: 2500,
      ints: [1, 4, 7],
      order: 1,
      perDay: 20,
    },
    rev: { bury: false, ease4: 1.3, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2 },
    lapse: { delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0 },
  },
};

const CONF = {
  nextPos: 1,
  estTimes: true,
  activeDecks: [1],
  sortType: 'noteFld',
  timeLim: 0,
  sortBackwards: false,
  addToCur: true,
  curDeck: 1,
  newBury: true,
  newSpread: 0,
  dueCounts: true,
  curModel: String(BASIC_MODEL_ID),
  collapseTime: 1200,
};

const stripTags = (html: string) => html.replace(/<[^>]*>/g, '');

/** Anki's duplicate check: the first 8 hex digits of the SHA-1 of the first field without HTML. */
async function checksum(text: string): Promise<number> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(stripTags(text)));
  const hex = [...new Uint8Array(digest).slice(0, 4)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return parseInt(hex, 16);
}

/**
 * Writes a legacy Anki deck package (zip with a schema 11 `collection.anki2` and numbered media files), the form
 * every Anki version imports. Content only: cards are new, nothing is scheduled. `html` turns a note's Markdown
 * into field HTML.
 */
export async function buildApkg(
  SQL: SqlJsStatic,
  notes: readonly ExportNote[],
  options: { html: (md: string) => string; media: readonly PackageMedia[]; now: number },
): Promise<Uint8Array> {
  const { now } = options;
  const seconds = Math.floor(now / 1000);
  const db = new SQL.Database();
  db.run(`CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null,
    ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null,
    models text not null, decks text not null, dconf text not null, tags text not null)`);
  db.run(`CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null,
    usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null,
    flags integer not null, data text not null)`);
  db.run(`CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null,
    mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null,
    ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null,
    odue integer not null, odid integer not null, flags integer not null, data text not null)`);
  db.run(`CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null,
    ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null)`);
  db.run('CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null)');
  db.run('CREATE INDEX ix_notes_usn ON notes (usn)');
  db.run('CREATE INDEX ix_cards_usn ON cards (usn)');
  db.run('CREATE INDEX ix_revlog_usn ON revlog (usn)');
  db.run('CREATE INDEX ix_cards_nid ON cards (nid)');
  db.run('CREATE INDEX ix_cards_sched ON cards (did, queue, due)');
  db.run('CREATE INDEX ix_revlog_cid ON revlog (cid)');
  db.run('CREATE INDEX ix_notes_csum ON notes (csum)');

  // Every prefix of a deck path is a deck of its own, as Anki shows `A::B` inside `A`.
  const deckIds = new Map<string, number>([['Default', 1]]);
  const deckFor = (path: readonly string[]): number => {
    let id = 1;
    for (let i = 1; i <= path.length; i++) {
      const name = path.slice(0, i).join('::');
      if (!deckIds.has(name)) deckIds.set(name, 2 + deckIds.size);
      id = deckIds.get(name) as number;
    }
    return id;
  };

  let seq = 0;
  for (const note of notes) {
    const did = deckFor(note.deckPath);
    const noteId = now + seq;
    const front = exportFront(note, options.html);
    const back = options.html(note.back);
    db.run('INSERT INTO notes VALUES (?,?,?,?,-1,?,?,?,?,0,?)', [
      noteId,
      note.guid,
      note.cloze ? CLOZE_MODEL_ID : BASIC_MODEL_ID,
      seconds,
      note.starred ? ' marked ' : '',
      `${front}\u001f${back}`,
      stripTags(front),
      await checksum(front),
      '',
    ]);
    db.run('INSERT INTO cards VALUES (?,?,?,0,?,-1,0,0,?,0,0,0,0,0,0,0,0,?)', [
      noteId,
      noteId,
      did,
      seconds,
      seq,
      '',
    ]);
    seq++;
  }

  const decks: Record<string, unknown> = {};
  for (const [name, id] of deckIds) decks[String(id)] = deckEntry(id, name, seconds);
  db.run('INSERT INTO col VALUES (1,?,?,?,11,0,0,0,?,?,?,?,?)', [
    seconds - (seconds % 86_400),
    now,
    now,
    JSON.stringify(CONF),
    JSON.stringify({
      [BASIC_MODEL_ID]: model(BASIC_MODEL_ID, 'Basic (Julia Studyfox)', false, seconds),
      [CLOZE_MODEL_ID]: model(CLOZE_MODEL_ID, 'Cloze (Julia Studyfox)', true, seconds),
    }),
    JSON.stringify(decks),
    JSON.stringify(DECK_CONFIG),
    '{}',
  ]);
  const collection = db.export();
  db.close();

  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {
    'collection.anki2': [collection, { level: 6 }],
  };
  const map: Record<string, string> = {};
  options.media.forEach((m, i) => {
    // Images are already compressed; storing them as they are keeps export fast.
    files[String(i)] = [m.bytes, { level: 0 }];
    map[String(i)] = m.name;
  });
  files['media'] = [new TextEncoder().encode(JSON.stringify(map)), { level: 6 }];
  return zipSync(files);
}
