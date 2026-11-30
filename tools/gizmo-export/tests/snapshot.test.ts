import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSnapshotCreate, runSnapshotDiff } from '../src/commands/snapshot.ts';
import { DebugLog } from '../src/debug.ts';
import {
  diffSnapshots,
  readSnapshotManifest,
  sha256Bytes,
  verifySnapshot,
  writeSnapshot,
  type SnapshotSourceRecord,
} from '../src/imports/snapshot.ts';
import { dataPathsFor } from '../src/paths.ts';
import { tmpDir } from './helpers.ts';

const deck = (name: string): SnapshotSourceRecord => ({
  kind: 'deck',
  gizmoId: '1',
  rootGizmoId: '1',
  endpoint: 'decks/:id',
  value: { deck_id: 1, name, child_decks: [] },
});

const card = (statement: string): SnapshotSourceRecord => ({
  kind: 'card',
  gizmoId: '2',
  rootGizmoId: '1',
  parentGizmoId: '1',
  endpoint: 'decks/:id/cards',
  value: { card_id: 2, deck_id: 1, statement },
});

describe('Gizmo source snapshots', () => {
  it('writes content-addressed objects and verifies their hashes', async () => {
    const importsDir = await tmpDir();
    const first = await writeSnapshot({
      importsDir,
      snapshotId: '20261130-120000',
      scrapedAt: 1,
      rootGizmoIds: ['1'],
      records: [deck('Cells'), card('What is ATP?')],
    });
    expect(first.counts).toEqual({ decks: 1, cards: 1, materials: 0, media: 0 });
    expect(first.resources.map((r) => r.kind)).toEqual(['card', 'deck']);
    await verifySnapshot(importsDir, first);

    const onDisk = await readSnapshotManifest(importsDir, first.snapshotId);
    expect(onDisk).toEqual(first);
    await expect(
      readFile(join(importsDir, first.resources[0]!.objectPath), 'utf8'),
    ).resolves.toContain('statement');
  });

  it('reuses unchanged objects and diffs added, changed and removed resources', async () => {
    const importsDir = await tmpDir();
    const previous = await writeSnapshot({
      importsDir,
      snapshotId: '20261130-120000',
      scrapedAt: 1,
      rootGizmoIds: ['1'],
      records: [deck('Cells'), card('Old')],
    });
    const current = await writeSnapshot({
      importsDir,
      snapshotId: '20261214-120000',
      scrapedAt: 2,
      rootGizmoIds: ['1'],
      previousSnapshotId: previous.snapshotId,
      records: [
        deck('Cells'),
        card('New'),
        {
          kind: 'material',
          gizmoId: 'note-1',
          rootGizmoId: '1',
          parentGizmoId: '1',
          endpoint: 'decks/:id/notes',
          value: { title: 'Revision note', body: 'Keep exactly' },
        },
      ],
    });

    expect(diffSnapshots(previous, current)).toEqual({
      previousSnapshotId: '20261130-120000',
      currentSnapshotId: '20261214-120000',
      added: ['material:note-1'],
      changed: ['card:2'],
      removed: [],
      unchanged: ['deck:1'],
    });
    const deckHash = previous.resources.find((r) => r.kind === 'deck')!.contentHash;
    expect(current.resources.find((r) => r.kind === 'deck')!.contentHash).toBe(deckHash);
  });

  it('refuses redacted values rather than silently changing source data', async () => {
    const importsDir = await tmpDir();
    await expect(
      writeSnapshot({
        importsDir,
        snapshotId: '20261130-120000',
        scrapedAt: 1,
        rootGizmoIds: ['1'],
        records: [{ ...card('[REDACTED]') }],
      }),
    ).rejects.toThrow(/redacted/);
  });

  it('rejects damaged objects', async () => {
    const importsDir = await tmpDir();
    const manifest = await writeSnapshot({
      importsDir,
      snapshotId: '20261130-120000',
      scrapedAt: 1,
      rootGizmoIds: ['1'],
      records: [deck('Cells')],
    });
    await writeFile(join(importsDir, manifest.resources[0]!.objectPath), '{"deck_id":999}\n');
    await expect(verifySnapshot(importsDir, manifest)).rejects.toThrow(/wrong (hash|size)/);
  });

  it('stores media bytes by hash without JSON wrapping', async () => {
    const importsDir = await tmpDir();
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const hash = sha256Bytes(bytes);
    const manifest = await writeSnapshot({
      importsDir,
      snapshotId: '20261130-120000',
      scrapedAt: 1,
      rootGizmoIds: ['1'],
      records: [
        {
          kind: 'media',
          gizmoId: hash,
          rootGizmoId: 'shared',
          endpoint: 'media.test/image',
          binary: bytes,
          extension: 'png',
        },
      ],
    });
    expect(manifest.counts.media).toBe(1);
    expect(manifest.resources[0]!.objectPath).toBe(`media/${hash}.png`);
    expect(await readFile(join(importsDir, manifest.resources[0]!.objectPath))).toEqual(
      Buffer.from(bytes),
    );
    await verifySnapshot(importsDir, manifest);
  });

  it('creates snapshots from raw Gizmo responses and diffs the next run', async () => {
    const root = await tmpDir();
    const dataDir = join(root, 'data');
    const importsDir = join(root, 'imports_gizmo_ai');
    const paths = dataPathsFor(root, dataDir);
    const env = { paths, debug: new DebugLog(false) };
    const raw = async (runId: string, statement: string) => {
      const runDir = join(paths.rawDir, runId);
      await mkdir(join(runDir, 'responses'), { recursive: true });
      await writeFile(
        join(runDir, 'manifest.json'),
        JSON.stringify({ startedAt: Date.UTC(2026, 10, 30, 12) }),
      );
      const responses = [
        {
          seq: 1,
          url: 'https://proxy.gizmo.ai/api/get_deck',
          pattern: 'proxy.gizmo.ai/api/get_deck',
          method: 'POST',
          status: 200,
          capturedAt: 1,
          body: {
            deck_id: 1,
            name: 'Root',
            parent_deck_id: null,
            direct_num_cards: 1,
            total_num_cards: 1,
            child_decks: [],
          },
        },
        {
          seq: 2,
          url: 'https://proxy.gizmo.ai/api/get_deck',
          pattern: 'proxy.gizmo.ai/api/get_deck',
          method: 'POST',
          status: 200,
          capturedAt: 2,
          body: {
            deck_id: 1,
            offset: 0,
            cards: [
              {
                card_id: 2,
                deck_id: 1,
                statement,
                question_source: {
                  question: {
                    question_format: 'CLOZE',
                    prompt: { front: statement, back: statement },
                    segments: {},
                  },
                },
              },
            ],
          },
        },
      ];
      for (const [index, response] of responses.entries()) {
        await writeFile(
          join(runDir, 'responses', `${String(index + 1).padStart(5, '0')}-response.json`),
          JSON.stringify(response),
        );
      }
    };

    await raw('20261130-120000', 'First');
    await runSnapshotCreate(env, { run: '20261130-120000', out: importsDir, rootIds: ['1'] });
    await raw('20261214-120000', 'Second');
    await runSnapshotCreate(env, { run: '20261214-120000', out: importsDir, rootIds: ['1'] });
    const diffFile = join(root, 'diff.json');
    await runSnapshotDiff(env, {
      previous: '20261130-120000',
      current: '20261214-120000',
      out: diffFile,
      importsDir,
    });
    expect(JSON.parse(await readFile(diffFile, 'utf8'))).toMatchObject({
      changed: ['card:2'],
      unchanged: ['deck:1'],
    });
  });
});
