import { describe, expect, it } from 'vitest';
import {
  BUNDLE_VERSION,
  checkBundleIntegrity,
  parseBundle,
  type ExportBundle,
  type ReviewLog,
} from '../src/index.ts';
import { SHA_A, sampleBundle } from './fixtures.ts';

describe('bundle schema', () => {
  it('accepts a valid bundle and applies defaults for omitted collections', () => {
    const { schedule: _s, reviewLogs: _r, media: _m, ...rest } = sampleBundle();
    const parsed = parseBundle(rest);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.schedule).toEqual([]);
      expect(parsed.value.cards).toHaveLength(2);
    }
  });

  it('survives a JSON round trip unchanged', () => {
    const bundle = sampleBundle();
    const parsed = parseBundle(JSON.parse(JSON.stringify(bundle)));
    expect(parsed.ok && parsed.value).toEqual(bundle);
  });

  it('upgrades version 1 to 4 bundles and accepts what later versions added', () => {
    for (const version of [1, 2, 3, 4]) {
      const { deletions: _d, mascots: _m, ...older } = sampleBundle();
      const parsed = parseBundle({ ...older, version });
      expect(parsed.ok && parsed.value.version).toBe(BUNDLE_VERSION);
      expect(parsed.ok && parsed.value.settings).toBeUndefined();
      expect(parsed.ok && parsed.value.deletions).toEqual([]);
      expect(parsed.ok && parsed.value.mascots).toEqual([]);
    }

    const log = {
      id: 'r1',
      cardId: 'c1',
      deckId: 'd1',
      rating: 2,
      state: 2,
      reviewedAt: 1,
      due: 2,
      scheduledDays: 1,
      stability: 1,
      difficulty: 5,
      questionKind: 'match_pairs',
      correct: false,
      durationMs: 10,
    };
    expect(parseBundle({ ...sampleBundle(), reviewLogs: [log] }).ok).toBe(true);
    expect(parseBundle({ ...sampleBundle(), version: BUNDLE_VERSION + 1 }).ok).toBe(false);
  });

  it('carries optional study settings through a JSON round trip', () => {
    const study = { newPerDay: 7, questionMode: 'typing', desiredRetention: 0.92 };
    const parsed = parseBundle(
      JSON.parse(JSON.stringify({ ...sampleBundle(), settings: { study } })),
    );
    expect(parsed.ok && parsed.value.settings).toEqual({ study });
    expect(parseBundle({ ...sampleBundle(), settings: { study: { newPerDay: 'many' } } }).ok).toBe(
      false,
    );
  });

  it('carries uploaded mascots and the chosen mascot, and needs each mascot listed in media', () => {
    const mascot = {
      id: SHA_A,
      name: 'Blob',
      mime: 'image/png',
      width: 64,
      height: 64,
      animated: false,
      addedAt: 1,
    };
    const settings = { appearance: { mascot: `upload:${SHA_A}` } };
    const withMedia = {
      ...sampleBundle(),
      mascots: [mascot],
      media: [{ id: SHA_A, mime: 'image/png', size: 3 }],
      settings,
    };
    const parsed = parseBundle(JSON.parse(JSON.stringify(withMedia)));
    expect(parsed.ok && parsed.value.mascots).toEqual([mascot]);
    expect(parsed.ok && parsed.value.settings).toEqual(settings);
    if (parsed.ok) expect(checkBundleIntegrity(parsed.value).errors).toEqual([]);

    const orphan = parseBundle({ ...withMedia, media: [] });
    expect(orphan.ok && checkBundleIntegrity(orphan.value).errors).toEqual([
      `mascot ${SHA_A}: media not listed in bundle`,
    ]);
  });

  it('rejects unknown card types and a wrong schema id with readable paths', () => {
    const bad = sampleBundle() as unknown as Record<string, unknown>;
    bad.schema = 'something-else';
    (bad.cards as unknown[])[0] = { id: 'x', type: 'hologram' };
    const parsed = parseBundle(bad);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.errors.some((e) => e.startsWith('schema'))).toBe(true);
      expect(parsed.errors.some((e) => e.startsWith('cards.0'))).toBe(true);
    }
  });
});

describe('checkBundleIntegrity', () => {
  it('passes for a consistent bundle', () => {
    expect(checkBundleIntegrity(sampleBundle())).toEqual({ errors: [], warnings: [] });
  });

  it('reports orphans, duplicates and missing media', () => {
    const bundle = sampleBundle();
    bundle.cards.push({ ...bundle.cards[0]!, id: 'c1' });
    bundle.cards.push({ ...bundle.cards[0]!, id: 'c3', deckId: 'nope' });
    bundle.cards.push({
      id: 'c4',
      deckId: 'd1',
      type: 'image_question',
      position: 2,
      starred: false,
      createdAt: 1,
      updatedAt: 1,
      content: { mediaId: SHA_A, labels: [] },
    });
    bundle.decks.push({ id: 'd2', title: 'Empty', createdAt: 1, updatedAt: 1 });
    const report = checkBundleIntegrity(bundle);
    expect(report.errors).toContain('duplicate card id: c1');
    expect(report.errors).toContain('card c3: missing deck nope');
    expect(report.warnings).toContain(`card c4: media ${SHA_A} not listed in bundle`);
    expect(report.warnings.some((w) => w.includes('deck d2'))).toBe(true);
  });

  it('accepts review history of deleted cards and rejects contradictory deletions', () => {
    const log: ReviewLog = {
      id: 'r9',
      cardId: 'gone',
      deckId: 'd1',
      rating: 3,
      state: 2,
      reviewedAt: 1,
      due: 2,
      scheduledDays: 1,
      stability: 1,
      difficulty: 5,
      questionKind: 'typing',
      correct: true,
      durationMs: 10,
    };
    const orphan: ExportBundle = { ...sampleBundle(), reviewLogs: [log] };
    expect(checkBundleIntegrity(orphan).errors).toContain('reviewLog r9: unknown card gone');

    const kept: ExportBundle = {
      ...orphan,
      deletions: [{ kind: 'card', id: 'gone', gizmoId: 'g-gone', deletedAt: 5 }],
    };
    expect(checkBundleIntegrity(kept).errors).toEqual([]);
    const parsed = parseBundle(JSON.parse(JSON.stringify(kept)));
    expect(parsed.ok && parsed.value.deletions).toEqual(kept.deletions);

    const contradictory: ExportBundle = {
      ...sampleBundle(),
      deletions: [
        { kind: 'card', id: 'c1', deletedAt: 5 },
        { kind: 'deck', id: 'd1', deletedAt: 5 },
        { kind: 'deck', id: 'd1', deletedAt: 6 },
      ],
    };
    const report = checkBundleIntegrity(contradictory);
    expect(report.errors).toContain('card c1 is listed and also marked deleted');
    expect(report.errors).toContain('deck d1 is listed and also marked deleted');
    expect(report.errors).toContain('duplicate deletion id: deck:d1');
  });
});
