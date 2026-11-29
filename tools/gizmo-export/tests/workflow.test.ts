import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  emptyConfig,
  loadConfig,
  normalizeHost,
  parseConfig,
  saveConfig,
  setConfigValue,
} from '../src/config.ts';
import {
  loadCheckpoint,
  newCheckpoint,
  pendingDecks,
  saveCheckpoint,
} from '../src/extract/checkpoint.ts';
import { collectDeckLinks } from '../src/extract/links.ts';
import { hasSettled, scrollUntilSettled } from '../src/extract/scroll.ts';
import { KillSwitch, KillSwitchError } from '../src/guard.ts';
import {
  dataPathsFor,
  dateStamp,
  findRepoRoot,
  listRunIds,
  newRunId,
  resolveDataPaths,
  resolveRunId,
} from '../src/paths.ts';
import { tmpDir } from './helpers.ts';

describe('paths', () => {
  it('finds the workspace root by walking up to package.json with workspaces', () => {
    const root = findRepoRoot();
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))).toHaveProperty(
      'workspaces',
    );
  });

  it('honours DAZ_GIZMO_DATA and lays out the data directories', () => {
    const paths = resolveDataPaths({ DAZ_GIZMO_DATA: '/somewhere/else' });
    expect(paths.dataDir).toBe('/somewhere/else');
    expect(paths.profileDir).toBe('/somewhere/else/.browser-profile');
    expect(paths.configFile).toBe('/somewhere/else/.run/config.json');
    expect(paths.mediaIndexFile).toBe('/somewhere/else/media/index.json');
    expect(paths.reconDocFile.endsWith('docs/recon/network-shapes.md')).toBe(true);
    expect(resolveDataPaths({}).dataDir).toBe(join(paths.repoRoot, 'data'));
  });

  it('builds sortable run ids and bundle date stamps', () => {
    expect(newRunId(new Date(Date.UTC(2026, 0, 2, 3, 4, 5)))).toBe('20260102-030405');
    expect(dateStamp(Date.UTC(2026, 10, 29, 23, 59))).toBe('20261129');
  });

  it('lists raw runs (ignoring recon) and resolves "latest"', async () => {
    const dir = await tmpDir();
    const paths = dataPathsFor(dir, dir);
    for (const name of ['20260101-000000', '20260301-000000', 'recon']) {
      await mkdir(join(paths.rawDir, name), { recursive: true });
    }
    expect(await listRunIds(paths)).toEqual(['20260101-000000', '20260301-000000']);
    expect(await resolveRunId(paths, 'latest')).toBe('20260301-000000');
    expect(await resolveRunId(paths, '20260101-000000')).toBe('20260101-000000');
    await expect(resolveRunId(paths, '../etc')).rejects.toThrow(/Invalid run id/);
    await expect(resolveRunId(dataPathsFor(dir, join(dir, 'none')), 'latest')).rejects.toThrow(
      /No raw runs/,
    );
  });
});

describe('config', () => {
  it('normalises hosts and validates values', () => {
    expect(normalizeHost(' HTTPS://API.Example.Test/v1 ')).toBe('api.example.test');
    expect(normalizeHost('*.cdn.test')).toBe('*.cdn.test');
    expect(() => normalizeHost('bad host')).toThrow(/Invalid host/);
    expect(() => normalizeHost('a/b')).toThrow(/Invalid host/);
  });

  it('sets keys, accepts comma lists, de-duplicates and clears with no value', () => {
    let c = setConfigValue(emptyConfig(), 'apiHosts', ['a.test,b.test', 'a.test']);
    expect(c.apiHosts).toEqual(['a.test', 'b.test']);
    c = setConfigValue(c, 'deckLinkPattern', ['/decks/[\\w-]+']);
    c = setConfigValue(c, 'deckListUrl', ['/my-decks']);
    expect(c.deckListUrl).toBe('https://app.gizmo.ai/my-decks');
    expect(() => setConfigValue(c, 'deckListUrl', ['https://evil.example.org/x'])).toThrow(
      /app\.gizmo\.ai/,
    );
    expect(() => setConfigValue(c, 'deckLinkPattern', ['(unclosed'])).toThrow(/regular expression/);
    c = setConfigValue(c, 'deckLinkPattern', []);
    expect(c.deckLinkPattern).toBeUndefined();
    expect(setConfigValue(c, 'apiHosts', []).apiHosts).toEqual([]);
  });

  it('round-trips through the config file and tolerates a missing one', async () => {
    const dir = await tmpDir();
    const paths = dataPathsFor(dir, dir);
    expect(await loadConfig(paths)).toEqual(emptyConfig());
    const config = parseConfig({
      apiHosts: ['API.test'],
      mediaHosts: ['img.test'],
      deckLinkPattern: '/d/',
    });
    await saveConfig(paths, config);
    expect(await loadConfig(paths)).toEqual(config);
    await writeFile(paths.configFile, '{"apiHosts": "not-an-array-of-strings", "mediaHosts": [1]}');
    await expect(loadConfig(paths)).rejects.toThrow(/mediaHosts must be a string array/);
  });
});

describe('collectDeckLinks', () => {
  const config = { apiHosts: [], mediaHosts: [] };
  const base = 'https://app.gizmo.ai/my-decks';

  it('keeps matching, allowlisted, de-duplicated links and never the list page itself', () => {
    const links = collectDeckLinks(
      [
        '/deck/one',
        'https://app.gizmo.ai/deck/one#section',
        '/deck/two?x=1',
        '/my-decks',
        '/settings',
        'https://evil.example.org/deck/three',
        'mailto:a@b.test',
        'http://app.gizmo.ai/deck/four',
      ],
      base,
      ['/deck/\\w+'],
      config,
    );
    expect(links).toEqual(['https://app.gizmo.ai/deck/one', 'https://app.gizmo.ai/deck/two?x=1']);
  });

  it('supports several patterns', () => {
    expect(collectDeckLinks(['/a/1', '/b/2', '/c/3'], base, ['/a/', '/c/'], config)).toEqual([
      'https://app.gizmo.ai/a/1',
      'https://app.gizmo.ai/c/3',
    ]);
  });
});

describe('scrolling', () => {
  const sample = (height: number, atBottom: boolean, responses: number) => ({
    height,
    atBottom,
    responses,
  });

  it('is settled only when height and responses stay flat at the bottom', () => {
    expect(hasSettled([sample(10, true, 1), sample(10, true, 1)], 3)).toBe(false);
    expect(hasSettled([sample(10, true, 1), sample(10, true, 1), sample(10, true, 1)], 3)).toBe(
      true,
    );
    expect(hasSettled([sample(10, true, 1), sample(10, true, 2), sample(10, true, 2)], 3)).toBe(
      false,
    );
    expect(hasSettled([sample(10, false, 1), sample(10, false, 1), sample(10, false, 1)], 3)).toBe(
      false,
    );
  });

  it('keeps scrolling while content grows, then stops, bounded by maxScrolls', async () => {
    const heights = [100, 200, 300, 300, 300, 300, 300];
    let i = 0;
    const deps = (maxScrolls: number) => ({
      step: async () => ({
        height: heights[Math.min(i++, heights.length - 1)] as number,
        atBottom: true,
      }),
      responseCount: () => 0,
      pause: async () => undefined,
      killSwitch: new KillSwitch(),
      maxScrolls,
      patience: 3,
    });
    expect(await scrollUntilSettled(deps(50))).toEqual({ rounds: 5, settled: true });
    i = 0;
    expect(await scrollUntilSettled(deps(4))).toEqual({ rounds: 4, settled: false });
  });

  it('aborts as soon as the kill switch trips', async () => {
    const killSwitch = new KillSwitch();
    let steps = 0;
    await expect(
      scrollUntilSettled({
        step: async () => {
          steps += 1;
          killSwitch.trip('test');
          return { height: 1, atBottom: false };
        },
        responseCount: () => 0,
        pause: async () => undefined,
        killSwitch,
        maxScrolls: 10,
      }),
    ).rejects.toBeInstanceOf(KillSwitchError);
    expect(steps).toBe(1);
  });
});

describe('checkpoint', () => {
  it('skips completed decks, honours --limit and survives a round trip', async () => {
    const cp = newCheckpoint('20260101-000000', ['u1', 'u2', 'u3', 'u4'], 1);
    cp.completed.push('u1');
    expect(pendingDecks(cp)).toEqual(['u2', 'u3', 'u4']);
    expect(pendingDecks(cp, 2)).toEqual(['u2', 'u3']);
    expect(pendingDecks(cp, 0)).toEqual([]);

    const dir = await tmpDir();
    expect(await loadCheckpoint(dir)).toBeUndefined();
    await saveCheckpoint(dir, cp);
    expect(await loadCheckpoint(dir)).toEqual(cp);
  });
});
