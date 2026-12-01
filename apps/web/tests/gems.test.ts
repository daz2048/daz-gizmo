import { describe, expect, it } from 'vitest';
import { buildBackupBundle } from '../src/features/importExport/backup.ts';
import { importBundle } from '../src/features/importExport/importBundle.ts';
import { computeEarnings, dayActivity, questBoard, weekStart } from '../src/features/gems/earn.ts';
import { SEED_GEMS } from '../src/features/gems/rules.ts';
import {
  applyStreakFreezes,
  buyCosmetic,
  buyPack,
  drawChestPrize,
  ensureGemSeed,
  loadWallet,
  openChest,
  repairDay,
  spendHint,
} from '../src/features/gems/wallet.ts';
import { loadHomeStats } from '../src/features/stats/stats.ts';
import { setSetting, SETTING_KEYS } from '../src/db/repositories/settings.ts';
import { maxHints, eliminatedOptions, typingHint } from '../src/features/study/hints.ts';
import { DAY, freshDb, NOW, reviewLog } from './helpers.ts';

const TZ = 'UTC';
const today = '2026-01-15';
const log = (id: string, cardId: string, at: number, extra = {}) =>
  reviewLog(id, cardId, 'd1', { reviewedAt: at, ...extra });

describe('earning gems', () => {
  it('pays one gem per first try of the day that was right, not for flashcards or after a hint', () => {
    const activity = dayActivity(
      [
        log('1', 'a', NOW),
        log('2', 'a', NOW + 1000), // second try of the day: nothing
        log('3', 'b', NOW + 2000, { correct: false }),
        log('4', 'b', NOW + 3000), // right on the second try: nothing
        log('5', 'c', NOW + 4000, { questionKind: 'flashcard' }),
        log('6', 'd', NOW + 5000, { hinted: true }),
        log('7', 'a', NOW + DAY), // a new day is a new first try
      ],
      TZ,
    );
    expect(activity.get(today)?.firstTryCorrect).toBe(1);
    expect(computeEarnings(activity, new Set(), today).answers).toBe(2);
    expect(computeEarnings(activity, new Set(), '2026-01-16').answers).toBe(1);
  });

  it('counts the longest first-try run; a miss breaks it and a flashcard does not', () => {
    const logs = ['a', 'b', 'x', 'c', 'd', 'e'].map((card, i) =>
      log(String(i), card, NOW + i * 1000, {
        correct: card !== 'x',
        ...(card === 'd' ? { questionKind: 'flashcard' as const } : {}),
      }),
    );
    expect(dayActivity(logs, TZ).get(today)?.bestRun).toBe(2);
  });

  it('adds tier bonuses, daily and weekly quests and streak milestones reached after gems started', () => {
    const logs = Array.from({ length: 50 }, (_, i) => log(`r${i}`, `c${i}`, NOW + i * 1000));
    const activity = dayActivity(logs, TZ);
    const earned = computeEarnings(activity, new Set(), today);
    // 50 first tries; Topaz +5 and Sapphire +10; 25 answers +10 and a run of 10 +15 (one deck only).
    expect(earned).toEqual({ answers: 50, tierBonus: 15, quests: 25, total: 90 });

    const week = Array.from({ length: 5 }, (_, i) =>
      log(`w${i}`, 'w', Date.parse('2026-01-12T09:00:00Z') + i * DAY),
    );
    expect(computeEarnings(dayActivity(week, TZ), new Set(), '2026-01-12').quests).toBe(50);

    const run = new Set(
      Array.from({ length: 30 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`),
    );
    expect(computeEarnings(new Map(), run, '2026-01-01').quests).toBe(50 + 300);
    expect(computeEarnings(new Map(), run, '2026-01-10').quests).toBe(300);
  });

  it('shows today’s quests, this week’s quest and the next streak milestone', () => {
    const board = questBoard(dayActivity([log('1', 'a', NOW)], TZ), today, 12);
    expect(board.map((q) => [q.id, q.progress, q.target])).toEqual([
      ['answers', 1, 25],
      ['firstTryRun', 1, 10],
      ['decks', 1, 2],
      ['studyDays', 1, 5],
      ['streak', 12, 30],
    ]);
    expect(weekStart('2026-01-18')).toBe('2026-01-12');
  });
});

describe('gem wallet', () => {
  it('starts once with the Gizmo balance and a streak freeze, earning only from then on', async () => {
    const db = freshDb();
    await db.reviewLogs.add(log('old', 'a', NOW - 3 * DAY));
    expect(await ensureGemSeed(db, NOW)).toBe(true);
    expect(await ensureGemSeed(db, NOW + DAY)).toBe(false);
    await db.reviewLogs.add(log('new', 'b', NOW + 1000));
    const wallet = await loadWallet(db, NOW + 2000, TZ);
    expect(wallet.balance).toBe(SEED_GEMS + 1);
    expect(wallet.inventory).toEqual({ freeze: 1, repair: 0, hint: 0 });
  });

  it('buys packs and looks only with enough gems, and never the same look twice', async () => {
    const db = freshDb();
    await ensureGemSeed(db, NOW);
    expect(await buyPack(db, 'hint', { qty: 5, price: 75 }, NOW, TZ)).toBe('ok');
    expect(await buyPack(db, 'hint', { qty: 5, price: 1 }, NOW, TZ)).toBe('unknown');
    expect(await buyCosmetic(db, 'palette:sunset', NOW, TZ)).toBe('ok');
    expect(await buyCosmetic(db, 'palette:sunset', NOW, TZ)).toBe('owned');
    expect(await buyCosmetic(db, 'palette:aurora', NOW, TZ)).toBe('short');
    const wallet = await loadWallet(db, NOW, TZ);
    expect(wallet.balance).toBe(SEED_GEMS - 75 - 400);
    expect(wallet.inventory.hint).toBe(5);
    expect([...wallet.owned]).toEqual(['palette:sunset']);
    expect(await spendHint(db, 'card', NOW)).toBe(true);
    expect((await loadWallet(db, NOW, TZ)).inventory.hint).toBe(4);
  });

  it('uses freezes for a missed gap only when there are enough for all of it', async () => {
    const db = freshDb();
    await ensureGemSeed(db, NOW - 10 * DAY);
    await db.reviewLogs.add(log('r', 'a', NOW - 3 * DAY));
    // Missed two days with one freeze: the freeze is kept and the streak is broken.
    expect(await applyStreakFreezes(db, NOW, TZ)).toBe(0);
    expect((await loadHomeStats(db, NOW, TZ)).streak).toBe(0);

    await buyPack(db, 'freeze', { qty: 1, price: 200 }, NOW, TZ);
    expect(await applyStreakFreezes(db, NOW, TZ)).toBe(2);
    expect(await applyStreakFreezes(db, NOW, TZ)).toBe(0);
    const stats = await loadHomeStats(db, NOW, TZ);
    expect(stats.streak).toBe(3);
    expect(stats.calendar.filter((d) => d.protection === 'freeze').map((d) => d.day)).toEqual([
      '2026-01-13',
      '2026-01-14',
    ]);
    expect((await loadWallet(db, NOW, TZ)).inventory.freeze).toBe(0);
  });

  it('repairs a missed past day once, never a reviewed day or today', async () => {
    const db = freshDb();
    await setSetting(db, SETTING_KEYS.streakSeed, { days: 0, anchor: today });
    await ensureGemSeed(db, NOW - 10 * DAY);
    await buyPack(db, 'repair', { qty: 1, price: 300 }, NOW, TZ);
    await db.reviewLogs.bulkAdd([log('a', 'a', NOW - 2 * DAY), log('b', 'b', NOW)]);
    expect(await repairDay(db, '2026-01-13', NOW, TZ)).toBe(false);
    expect(await repairDay(db, today, NOW, TZ)).toBe(false);
    expect(await repairDay(db, '2026-01-14', NOW, TZ)).toBe(true);
    expect(await repairDay(db, '2026-01-12', NOW, TZ)).toBe(false);
    expect((await loadHomeStats(db, NOW, TZ)).streak).toBe(3);
  });

  it('opens a chest for its price and never gives a look already owned', async () => {
    const owned = new Set([
      'palette:sunset',
      'palette:lavender',
      'palette:aurora',
      'palette:ember',
    ]);
    for (let r = 0; r < 1; r += 0.01) {
      expect(drawChestPrize(owned, () => r).kind).not.toBe('cosmetic');
    }
    const db = freshDb();
    await ensureGemSeed(db, NOW);
    expect(await openChest(db, NOW, () => 0, TZ)).toBe('short');
    await db.gemLedger.add({ id: 'gift', at: NOW, kind: 'grant', gems: 1000 });
    expect(await openChest(db, NOW, () => 0, TZ)).toEqual({
      kind: 'powerUp',
      item: 'freeze',
      qty: 3,
    });
    const wallet = await loadWallet(db, NOW, TZ);
    expect(wallet.balance).toBe(SEED_GEMS);
    expect(wallet.inventory.freeze).toBe(4);
  });

  it('travels in backups: a restore brings the ledger back and merging twice never pays twice', async () => {
    const db = freshDb();
    await ensureGemSeed(db, NOW);
    await buyPack(db, 'hint', { qty: 5, price: 75 }, NOW, TZ);
    const bundle = await buildBackupBundle(db, { now: NOW });
    expect(bundle.gemLedger).toHaveLength(2);

    const other = freshDb();
    await ensureGemSeed(other, NOW + DAY);
    await importBundle(other, bundle, { mode: 'merge', now: NOW });
    await importBundle(other, bundle, { mode: 'merge', now: NOW });
    const merged = await loadWallet(other, NOW + DAY, TZ);
    expect(merged.balance).toBe(SEED_GEMS - 75);
    expect(merged.inventory.hint).toBe(5);

    const restored = freshDb();
    await ensureGemSeed(restored, NOW + DAY);
    await importBundle(restored, bundle, { mode: 'replace', now: NOW });
    expect(await restored.gemLedger.count()).toBe(2);
  });
});

describe('hints', () => {
  it('stop before giving the answer away', () => {
    const base = { cardId: 'c', prompt: 'p', reveal: 'r' };
    expect(maxHints({ ...base, kind: 'typing', answers: ['cat', 'tiger'] })).toBe(4);
    expect(
      maxHints({
        ...base,
        kind: 'multiple_choice',
        options: ['a', 'b', 'c', 'd'],
        correctIndex: 2,
      }),
    ).toBe(2);
    expect(
      maxHints({ kind: 'true_false', cardId: 'c', statement: 's', answer: true, reveal: 'r' }),
    ).toBe(0);
    expect(typingHint('tiger', 2)).toBe('ti');
  });

  it('rule out wrong options only, in display order', () => {
    const question = {
      kind: 'multi_select' as const,
      cardId: 'c',
      prompt: 'p',
      reveal: 'r',
      options: ['a', 'b', 'c', 'd', 'e'],
      correct: [0, 2],
    };
    expect(maxHints(question)).toBe(2);
    expect([...eliminatedOptions(question, 2)]).toEqual([1, 3]);
  });
});
