import { zipSync } from 'fflate';
import type { SqlJsStatic } from 'sql.js';

export const MODEL = {
  basic: '1001',
  reversed: '1002',
  cloze: '1003',
  custom: '1004',
} as const;

export interface FixtureNote {
  guid: string;
  model: (typeof MODEL)[keyof typeof MODEL];
  fields: string[];
  tags?: string;
  deck?: string;
}

const model = (id: string, name: string, type: 0 | 1, fields: string[], templates: number) => ({
  id: Number(id),
  name,
  type,
  flds: fields.map((f, ord) => ({ name: f, ord })),
  tmpls: Array.from({ length: templates }, (_, ord) => ({ name: `Card ${ord + 1}`, ord })),
});

/** A hand-made schema 11 package like Anki's "Support older Anki versions" export, built without this app's writer. */
export function buildLegacyApkg(
  SQL: SqlJsStatic,
  notes: FixtureNote[],
  media: Record<string, Uint8Array> = {},
  collectionName = 'collection.anki2',
): Uint8Array {
  const db = new SQL.Database();
  db.run(`CREATE TABLE col (id integer primary key, crt integer, mod integer, scm integer, ver integer,
    dty integer, usn integer, ls integer, conf text, models text, decks text, dconf text, tags text)`);
  db.run(`CREATE TABLE notes (id integer primary key, guid text, mid integer, mod integer, usn integer,
    tags text, flds text, sfld text, csum integer, flags integer, data text)`);
  db.run(`CREATE TABLE cards (id integer primary key, nid integer, did integer, ord integer, mod integer,
    usn integer, type integer, queue integer, due integer, ivl integer, factor integer, reps integer,
    lapses integer, left integer, odue integer, odid integer, flags integer, data text)`);

  const models = {
    [MODEL.basic]: model(MODEL.basic, 'Basic', 0, ['Front', 'Back'], 1),
    [MODEL.reversed]: model(MODEL.reversed, 'Basic (and reversed card)', 0, ['Front', 'Back'], 2),
    [MODEL.cloze]: model(MODEL.cloze, 'Cloze', 1, ['Text', 'Back Extra'], 1),
    [MODEL.custom]: model(MODEL.custom, 'Vocabulary', 0, ['Word', 'Reading', 'Meaning'], 1),
  };
  const deckNames = ['Default', 'Languages::French', 'Science'];
  const decks = Object.fromEntries(
    deckNames.map((name, i) => [String(i + 1), { id: i + 1, name }]),
  );
  db.run('INSERT INTO col VALUES (1,0,0,0,11,0,0,0,?,?,?,?,?)', [
    '{}',
    JSON.stringify(models),
    JSON.stringify(decks),
    '{}',
    '{}',
  ]);

  notes.forEach((n, i) => {
    const id = 1000 + i;
    db.run('INSERT INTO notes VALUES (?,?,?,0,0,?,?,?,0,0,?)', [
      id,
      n.guid,
      Number(n.model),
      n.tags ?? '',
      n.fields.join('\u001f'),
      n.fields[0] ?? '',
      '',
    ]);
    const did = deckNames.indexOf(n.deck ?? 'Default') + 1;
    db.run('INSERT INTO cards VALUES (?,?,?,0,0,0,2,2,10,5,2500,3,0,0,0,0,0,?)', [id, id, did, '']);
  });
  const dbBytes = db.export();
  db.close();

  const files: Record<string, Uint8Array> = { [collectionName]: dbBytes };
  const map: Record<string, string> = {};
  Object.entries(media).forEach(([name, bytes], i) => {
    files[String(i)] = bytes;
    map[String(i)] = name;
  });
  files['media'] = new TextEncoder().encode(JSON.stringify(map));
  return zipSync(files);
}
