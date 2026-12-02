import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { parseBundle } from '@julia-studyfox/core';
import { APPEARANCE_KEY } from '../src/features/appearance/appearance.ts';
import { CosmeticGuard } from '../src/features/gems/CosmeticGuard.tsx';
import { buyCosmetic, ensureGemSeed } from '../src/features/gems/wallet.ts';
import { UmbrellaPicker } from '../src/features/mascots/UmbrellaPicker.tsx';
import { parseForecast } from '../src/features/weather/openMeteo.ts';
import { placeKey, type Place } from '../src/features/weather/place.ts';
import { writeWeatherStore } from '../src/features/weather/weatherStore.ts';
import { withContentHash } from '../src/db/repositories/cards.ts';
import { getSetting, SETTING_KEYS } from '../src/db/repositories/settings.ts';
import { buildBackupBundle, serializeBundle } from '../src/features/importExport/backup.ts';
import { importBundle } from '../src/features/importExport/importBundle.ts';
import {
  BUILTIN_MASCOTS,
  CLASSIC_MASCOT_ID,
  DEFAULT_MASCOT_ID,
  isMascotMetadata,
  readMetadata,
} from '../src/features/mascots/builtin.ts';
import { EXTENSION_MIME, sniffImage } from '../src/features/mascots/imageFormat.ts';
import { Mascot } from '../src/features/mascots/Mascot.tsx';
import { compactChoices, MascotPicker } from '../src/features/mascots/MascotPicker.tsx';
import { sanitiseSvg } from '../src/features/mascots/sanitiseSvg.ts';
import {
  addMascot,
  deleteMascot,
  getMascotChoice,
  resolveChoice,
  setMascotChoice,
  uploadChoice,
} from '../src/features/mascots/store.ts';
import {
  MASCOT_LIMITS,
  prepareMascotUpload,
  type ImageEnv,
  type PreparedMascot,
} from '../src/features/mascots/upload.ts';
import { base64ToBytes } from '../src/lib/binary.ts';
import { freshDb, NOW, PNG_B64, qaCard } from './helpers.ts';
import { renderWithApp } from './render.tsx';

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)),
  );
const be32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const pngChunk = (type: string, length = 0) => [
  ...be32(length),
  ...bytes(type),
  ...new Array<number>(length + 4).fill(0),
];
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (...chunks: number[][]) => bytes(PNG_SIG, ...chunks);

/** A GIF with no global colour table and `frames` one-pixel frames. */
const gif = (frames: number) => {
  const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x4c, 0x01, 0];
  const control = [0x21, 0xf9, 4, 0, 0, 0, 0, 0];
  return bytes(
    'GIF89a',
    [1, 0, 1, 0, 0, 0, 0],
    ...Array.from({ length: frames }, () => [...control, ...frame]),
    [0x3b],
  );
};
const webp = (flags: number) => bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0, flags]);

describe('sniffImage', () => {
  it('tells formats and animation apart by their bytes', () => {
    expect(sniffImage(png(pngChunk('IHDR', 13), pngChunk('IDAT')))).toEqual({
      mime: 'image/png',
      animated: false,
    });
    expect(sniffImage(png(pngChunk('IHDR', 13), pngChunk('acTL', 8), pngChunk('IDAT')))).toEqual({
      mime: 'image/png',
      animated: true,
    });
    expect(sniffImage(gif(1))).toEqual({ mime: 'image/gif', animated: false });
    expect(sniffImage(gif(3))).toEqual({ mime: 'image/gif', animated: true });
    expect(sniffImage(webp(0))).toEqual({ mime: 'image/webp', animated: false });
    expect(sniffImage(webp(0x02))).toEqual({ mime: 'image/webp', animated: true });
    expect(sniffImage(bytes([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      mime: 'image/jpeg',
      animated: false,
    });
    expect(
      sniffImage(bytes('<?xml version="1.0"?>\n<!-- hi -->\n<svg viewBox="0 0 1 1"/>')),
    ).toEqual({ mime: 'image/svg+xml', animated: false });
    expect(sniffImage(bytes('<svg><style>@keyframes a{}</style></svg>'))?.animated).toBe(true);
  });

  it('refuses anything else, whatever its name says', () => {
    expect(sniffImage(bytes('<html><svg></svg></html>'))).toBeNull();
    expect(sniffImage(bytes('%PDF-1.7'))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
});

describe('built-in mascots folder', () => {
  const dir = resolve(import.meta.dirname, '../../../mascots');
  const metadata = readMetadata(JSON.parse(readFileSync(join(dir, 'mascots.json'), 'utf8')));
  const images = readdirSync(dir).filter(
    (f) => extname(f).slice(1).toLowerCase() in EXTENSION_MIME,
  );

  it('has a complete metadata entry for every image and no entry without one', () => {
    expect(images.length).toBeGreaterThan(0);
    expect(Object.keys(metadata).sort()).toEqual([...images].sort());
  });

  it.each(images)('%s is the format its name says, within the size limit', (name) => {
    const data = new Uint8Array(readFileSync(join(dir, name)));
    expect(statSync(join(dir, name)).size).toBeLessThanOrEqual(MASCOT_LIMITS.storedBytes);
    const sniffed = sniffImage(data);
    expect(sniffed?.mime).toBe(EXTENSION_MIME[extname(name).slice(1).toLowerCase()]);
    if (sniffed?.mime === 'image/svg+xml') {
      expect(
        sanitiseSvg(new TextDecoder().decode(data)),
        'built-in SVGs must survive sanitising',
      ).not.toBeNull();
    }
  });

  it('lists the default first, then every file and Studyfox classic by category', () => {
    expect(BUILTIN_MASCOTS[0]?.id).toBe(DEFAULT_MASCOT_ID);
    expect(BUILTIN_MASCOTS.map((m) => m.id).sort()).toEqual(
      [CLASSIC_MASCOT_ID, ...images.map((f) => `builtin:${f.replace(/\.[^.]+$/, '')}`)].sort(),
    );
    expect(BUILTIN_MASCOTS.filter((m) => !m.url).map((m) => m.id)).toEqual([CLASSIC_MASCOT_ID]);
    const categories = BUILTIN_MASCOTS.slice(1).map((m) => m.category);
    expect(categories).toEqual(
      [...categories].sort(
        (a, b) =>
          ['busy-day', 'everyday', 'seasonal'].indexOf(a) -
          ['busy-day', 'everyday', 'seasonal'].indexOf(b),
      ),
    );
  });

  it.each(Object.entries(metadata).filter(([, m]) => m.wide))(
    '%s is marked wide and really is a wide picture',
    (name) => {
      const svg = readFileSync(join(dir, name), 'utf8');
      const [, , w = 0, h = 0] = (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '')
        .split(/\s+/)
        .map(Number);
      expect(w / h).toBeGreaterThan(1.3);
    },
  );

  it('rejects an unknown category or a non-boolean wide flag', () => {
    const base = { name: 'X', animated: true, credit: 'c', licence: 'l' };
    expect(isMascotMetadata({ ...base, category: 'busy-day', wide: true })).toBe(true);
    expect(isMascotMetadata({ ...base, category: 'party' })).toBe(false);
    expect(isMascotMetadata({ ...base, wide: 'yes' })).toBe(false);
  });
});

describe('sanitiseSvg', () => {
  it('removes scripts, handlers, foreign content and external references', () => {
    const out = sanitiseSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="alert(1)" viewBox="0 0 10 10">
        <script>alert(2)</script>
        <foreignObject><div>x</div></foreignObject>
        <image href="https://example.invalid/a.png"/>
        <use xlink:href="https://example.invalid/b.svg#x"/>
        <rect id="ok" width="1" height="1" fill="url(https://example.invalid/p)"/>
        <style>@import url(https://example.invalid/c.css);</style>
        <circle r="2" fill="url(#grad)"/>
      </svg>`,
    );
    expect(out).not.toBeNull();
    expect(out).not.toMatch(/script|onload|foreignObject|<image|example\.invalid|@import/i);
    expect(out).toContain('url(#grad)');
    expect(
      new DOMParser().parseFromString(out ?? '', 'image/svg+xml').querySelector('parsererror'),
    ).toBeNull();
  });

  it('rejects text that is not an SVG document', () => {
    expect(sanitiseSvg('<svg><unclosed></svg>')).toBeNull();
    expect(sanitiseSvg('<html></html>')).toBeNull();
  });
});

describe('prepareMascotUpload', () => {
  const env = (size: { width: number; height: number }, shrunkSize = 1000): ImageEnv => ({
    measure: () => Promise.resolve(size),
    shrink: () => Promise.resolve(new Blob([new Uint8Array(shrunkSize)], { type: 'image/webp' })),
    sanitiseSvg,
  });
  const stillPng = (extra = 0) =>
    new Blob([png(pngChunk('IHDR', 13), pngChunk('IDAT', extra))], { type: 'image/png' });
  const animatedGif = (extra = 0) =>
    new Blob([gif(2), new Uint8Array(extra)], { type: 'image/gif' });

  it('keeps a small image as it is', async () => {
    const result = await prepareMascotUpload(stillPng(), env({ width: 200, height: 100 }));
    expect(result.ok && result.mascot).toMatchObject({
      mime: 'image/png',
      width: 200,
      height: 100,
      animated: false,
      shrunk: false,
    });
  });

  it('shrinks a big still image and records its new size', async () => {
    const result = await prepareMascotUpload(stillPng(), env({ width: 2048, height: 1024 }));
    expect(result.ok && result.mascot).toMatchObject({
      mime: 'image/webp',
      width: 512,
      height: 256,
      shrunk: true,
    });
  });

  it('rejects a big animated image instead of losing its animation', async () => {
    const tooWide = await prepareMascotUpload(animatedGif(), env({ width: 2000, height: 2000 }));
    expect(tooWide.ok || tooWide.error).toMatch(/animated image .* limit is 1\.0 MB and 1024×1024/);
    const tooHeavy = await prepareMascotUpload(
      animatedGif(MASCOT_LIMITS.storedBytes),
      env({ width: 100, height: 100 }),
    );
    expect(tooHeavy.ok).toBe(false);
  });

  it('rejects files that are too large, too small, unreadable or not images', async () => {
    const huge = new Blob([new Uint8Array(MASCOT_LIMITS.uploadBytes + 1)]);
    expect(await prepareMascotUpload(huge, env({ width: 100, height: 100 }))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/largest file/),
    });
    expect(await prepareMascotUpload(stillPng(), env({ width: 32, height: 200 }))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/at least 64×64/),
    });
    const broken: ImageEnv = {
      ...env({ width: 1, height: 1 }),
      measure: () => Promise.reject(new Error('x')),
    };
    expect((await prepareMascotUpload(stillPng(), broken)).ok).toBe(false);
    const named = new File([bytes('just text')], 'cat.png', { type: 'image/png' });
    expect(await prepareMascotUpload(named, env({ width: 100, height: 100 }))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/not a PNG/),
    });
  });

  it('stores a sanitised SVG sized from its viewBox', async () => {
    const svg = new Blob([
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 150"><script>x</script><rect width="1" height="1"/></svg>',
    ]);
    const result = await prepareMascotUpload(svg, env({ width: 0, height: 0 }));
    expect(result.ok && result.mascot).toMatchObject({
      mime: 'image/svg+xml',
      width: 300,
      height: 150,
    });
    expect(result.ok && (await result.mascot.blob.text())).not.toContain('script');
  });
});

const prepared = (data: Uint8Array<ArrayBuffer> = base64ToBytes(PNG_B64)): PreparedMascot => ({
  blob: new Blob([data], { type: 'image/png' }),
  mime: 'image/png',
  width: 64,
  height: 64,
  animated: false,
  shrunk: false,
});

describe('mascot store', () => {
  it('falls back to the default for unknown or missing choices', () => {
    expect(resolveChoice(undefined, [])).toBe(DEFAULT_MASCOT_ID);
    expect(resolveChoice('builtin:nope', [])).toBe(DEFAULT_MASCOT_ID);
    expect(resolveChoice('upload:abc', [])).toBe(DEFAULT_MASCOT_ID);
    expect(resolveChoice('upload:abc', [{ id: 'abc' }])).toBe('upload:abc');
    expect(resolveChoice(DEFAULT_MASCOT_ID, [])).toBe(DEFAULT_MASCOT_ID);
    expect(resolveChoice(CLASSIC_MASCOT_ID, [])).toBe(CLASSIC_MASCOT_ID);
  });

  it('adds an upload once, caps how many are kept, and deletes it back to the default', async () => {
    const db = freshDb();
    const first = await addMascot(db, prepared(), '  My   cat ', NOW);
    expect(first).toMatchObject({ status: 'added', mascot: { name: 'My cat' } });
    if (first.status === 'full') return;
    expect((await addMascot(db, prepared(), 'Again', NOW)).status).toBe('exists');

    for (let i = 1; i < MASCOT_LIMITS.maxUploads; i++) {
      expect((await addMascot(db, prepared(new Uint8Array([i])), `m${i}`, NOW)).status).toBe(
        'added',
      );
    }
    expect((await addMascot(db, prepared(new Uint8Array([99])), 'over', NOW)).status).toBe('full');

    await setMascotChoice(db, uploadChoice(first.mascot.id));
    await deleteMascot(db, first.mascot.id);
    expect(await db.mascots.get(first.mascot.id)).toBeUndefined();
    expect(await db.media.get(first.mascot.id)).toBeUndefined();
    expect(await getMascotChoice(db)).toBeUndefined();
  });

  it('keeps the image when a card shows the same picture', async () => {
    const db = freshDb();
    const added = await addMascot(db, prepared(), 'Shared', NOW);
    if (added.status === 'full') throw new Error('unexpected');
    const id = added.mascot.id;
    await db.cards.put(withContentHash(qaCard('c1', 'd1', `![](media:${id})`)));
    await deleteMascot(db, id);
    expect(await db.mascots.get(id)).toBeUndefined();
    expect((await db.media.get(id))?.blob).toBeDefined();
  });
});

describe('mascots in backups', () => {
  it('always embeds uploaded mascots and restores them with the chosen mascot', async () => {
    const source = freshDb();
    const added = await addMascot(source, prepared(), 'Buddy', NOW);
    if (added.status === 'full') throw new Error('unexpected');
    await setMascotChoice(source, uploadChoice(added.mascot.id));

    const bundle = await buildBackupBundle(source, { now: NOW });
    expect(bundle.mascots).toEqual([added.mascot]);
    expect(bundle.settings?.appearance).toEqual({ mascot: uploadChoice(added.mascot.id) });
    expect(bundle.media.find((m) => m.id === added.mascot.id)?.dataBase64).toBe(PNG_B64);

    const parsed = parseBundle(JSON.parse(serializeBundle(bundle)));
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    const target = freshDb();
    await setMascotChoice(target, 'builtin:owl');
    const result = await importBundle(target, parsed.value, { mode: 'replace', now: NOW });
    expect(result.warnings).toEqual([]);
    expect(await target.mascots.toArray()).toEqual([added.mascot]);
    expect(await getSetting(target, SETTING_KEYS.mascot, null)).toBe(uploadChoice(added.mascot.id));
  });

  it('a restore leaves the choice alone when the file names a mascot that is not there', async () => {
    const source = freshDb();
    const bundle = await buildBackupBundle(source, { now: NOW });
    bundle.settings = { appearance: { mascot: 'upload:'.concat('c'.repeat(64)) } };
    const target = freshDb();
    await setMascotChoice(target, 'builtin:owl');
    await importBundle(target, bundle, { mode: 'replace', now: NOW });
    expect(await getMascotChoice(target)).toBe('builtin:owl');
  });
});

describe('mascot picker', () => {
  it('shows the chosen mascot on the home page and switches when another is picked', async () => {
    const { db } = renderWithApp(
      <>
        <Mascot />
        <MascotPicker />
      </>,
    );
    const mascot = screen.getByTestId('mascot');
    await waitFor(() => expect(mascot.dataset['mascot']).toBe(DEFAULT_MASCOT_ID));
    fireEvent.click(await screen.findByRole('radio', { name: 'Owl' }));
    await waitFor(() => expect(mascot.dataset['mascot']).toBe('builtin:owl'));
    expect(await getMascotChoice(db)).toBe('builtin:owl');
    expect(mascot.querySelector('img')?.getAttribute('src')).toMatch(/owl.*\.svg/);
  });

  it('shows a short row, and every mascot by category behind "Show all"', async () => {
    renderWithApp(<MascotPicker />);
    const row = await screen.findByTestId('mascot-picker');
    await waitFor(() => expect(within(row).getAllByRole('radio')).toHaveLength(8));
    expect(screen.queryByRole('heading', { name: 'Busy day' })).toBeNull();
    const toggle = screen.getByRole('button', { name: /^Show all \d+ mascots$/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('group', { name: 'Everyday' })).toBeTruthy();
    const seasonal = await screen.findByRole('group', { name: 'Seasonal' });
    expect(within(seasonal).getByRole('link', { name: /^Halloween ghost: locked/ })).toBeTruthy();
    const busy = screen.getByRole('group', { name: 'Busy day' });
    expect(within(busy).getByRole('radio', { name: "Studyfox's day" })).toBeTruthy();
    expect(
      within(busy).getByRole('link', { name: /^Penguin's day: locked, unlock for 800/ }),
    ).toBeTruthy();
    // Only the chosen tile animates; the others show a first frame.
    const blob = screen.getByRole('radio', { name: 'Bobbing blob' }).closest('label');
    expect(blob?.querySelector('canvas[data-still]')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Bobbing blob' }));
    await waitFor(() => expect(blob?.querySelector('img')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Show fewer mascots' })).toBeTruthy();
  });

  it('keeps the chosen mascot in the short row without reordering it', () => {
    const available = ['builtin:a', 'builtin:b', 'builtin:c', 'builtin:d'];
    expect(compactChoices(available, [], undefined, 3)).toEqual([
      DEFAULT_MASCOT_ID,
      'builtin:a',
      'builtin:b',
    ]);
    expect(compactChoices(available, [], 'builtin:a', 3)).toEqual([
      DEFAULT_MASCOT_ID,
      'builtin:a',
      'builtin:b',
    ]);
    expect(compactChoices(available, ['upload:x'], 'builtin:d', 3)).toEqual([
      DEFAULT_MASCOT_ID,
      'upload:x',
      'builtin:d',
    ]);
  });

  it('offers a gem-locked mascot as a link to the shop until it is owned', async () => {
    const { db } = renderWithApp(<MascotPicker />);
    fireEvent.click(await screen.findByRole('button', { name: /^Show all/ }));
    const locked = await screen.findByRole('link', {
      name: 'Rocket bunny: locked, unlock for 400 gems',
    });
    expect(locked.getAttribute('href')).toBe('/gems#looks-heading');
    expect(screen.queryByRole('radio', { name: 'Rocket bunny' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Owl' })).toBeTruthy();
    await db.gemLedger.add({
      id: 'bought',
      at: Date.now(),
      kind: 'purchase',
      gems: -400,
      item: 'mascot:rocket-bunny',
      qty: 1,
    });
    expect(await screen.findByRole('radio', { name: 'Rocket bunny' })).toBeTruthy();
  });
});

describe('rain umbrella', () => {
  afterEach(() => localStorage.clear());

  const look = (settings: Record<string, unknown>) =>
    localStorage.setItem(
      APPEARANCE_KEY,
      JSON.stringify({ version: 2, liveWeather: false, ...settings }),
    );
  /** Fresh live weather for a place, already cached, so nothing is fetched. */
  const liveWeather = (code: number) => {
    const place: Place = { name: 'Warsaw', latitude: 52.23, longitude: 21.01, source: 'chosen' };
    const at = Date.now() / 1000;
    const weather = parseForecast(
      {
        current: { time: at - 600, weather_code: code, is_day: 1, temperature_2m: 12 },
        daily: { sunrise: [at - 6 * 3600], sunset: [at + 6 * 3600] },
        hourly: { time: [at - 1800], precipitation_probability: [70] },
      },
      Date.now(),
    );
    writeWeatherStore(localStorage, {
      version: 1,
      place,
      cache: { placeKey: placeKey(place), weather, fetchedAt: Date.now() },
    });
  };
  const umbrellaOf = async (settings: Record<string, unknown>) => {
    look(settings);
    const { unmount } = renderWithApp(<Mascot size={100} />);
    const mascot = screen.getByTestId('mascot');
    await waitFor(() => expect(mascot.dataset['mascot']).toBe(DEFAULT_MASCOT_ID));
    const umbrella = screen.queryByTestId('mascot-umbrella');
    const found = umbrella && {
      umbrella: umbrella.dataset['umbrella'],
      shelter: umbrella.dataset['shelter'],
      cloud: umbrella.querySelector('[data-testid="umbrella-cloud"]') !== null,
      room: mascot.style.marginTop !== '',
    };
    unmount();
    return found;
  };

  it('opens over the mascot while the scenery shows rain or a storm, unless put away', async () => {
    const shown = { umbrella: 'classic', shelter: 'scenery', cloud: false, room: true };
    expect(await umbrellaOf({ background: 'scenery', scene: 'rain' })).toEqual(shown);
    expect(await umbrellaOf({ background: 'scenery', scene: 'storm' })).toEqual(shown);
    expect(await umbrellaOf({ background: 'scenery', scene: 'drizzle' })).toEqual(shown);
    expect(await umbrellaOf({ background: 'scenery', scene: 'heavy-rain' })).toEqual(shown);
    expect(await umbrellaOf({ background: 'scenery', scene: 'clear' })).toBeNull();
    expect(await umbrellaOf({ background: 'scenery', scene: 'rain', umbrella: 'none' })).toBeNull();
    // A hand-picked rainy scene does not count once the background shows no sky.
    expect(await umbrellaOf({ background: 'plain', scene: 'rain' })).toBeNull();
  });

  it('brings its own little rain cloud when live weather says rain but the background shows none', async () => {
    liveWeather(61);
    expect(await umbrellaOf({ background: 'plain', liveWeather: true })).toEqual({
      umbrella: 'classic',
      shelter: 'cloud',
      cloud: true,
      room: true,
    });
    // With the Scenery background the rain is already on screen, so the umbrella is enough.
    expect(await umbrellaOf({ background: 'scenery', liveWeather: true })).toMatchObject({
      shelter: 'scenery',
      cloud: false,
    });
    liveWeather(0);
    expect(await umbrellaOf({ background: 'plain', liveWeather: true })).toBeNull();
  });

  it('can be chosen or put away, sells the others for gems, and falls back when one is not owned', async () => {
    look({ umbrella: 'rainbow' });
    const { db } = renderWithApp(
      <>
        <CosmeticGuard />
        <UmbrellaPicker />
      </>,
    );
    const stored = () => JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? '{}') as object;
    await waitFor(() => expect(stored()).toMatchObject({ umbrella: 'classic' }));
    expect(await screen.findByTestId('umbrella-locked-polka-dot')).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Classic' }).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'No umbrella' }));
    expect(stored()).toMatchObject({ umbrella: 'none' });

    await ensureGemSeed(db, NOW);
    expect(await buyCosmetic(db, 'umbrella:polka-dot', NOW)).toBe('ok');
    fireEvent.click(await screen.findByRole('radio', { name: 'Polka dot' }));
    expect(stored()).toMatchObject({ umbrella: 'polka-dot' });
    expect(screen.queryByTestId('umbrella-locked-polka-dot')).toBeNull();
  });
});
