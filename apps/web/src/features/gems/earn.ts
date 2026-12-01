import type { ReviewLogRow } from '../../db/types.ts';
import { addDays, dayKey } from '../../lib/time.ts';
import { STREAK_TIERS } from '../stats/streakTiers.ts';
import {
  DAILY_QUESTS,
  STREAK_MILESTONES,
  TIER_BONUS,
  WEEKLY_QUEST,
  type QuestId,
  type QuestRule,
} from './rules.ts';

export type EarningLog = Pick<
  ReviewLogRow,
  'cardId' | 'deckId' | 'reviewedAt' | 'correct' | 'questionKind' | 'hinted'
>;

export interface DayActivity {
  answers: number;
  /** Correct first tries of the day that earn a gem: not self-marked, no hint. */
  firstTryCorrect: number;
  /** Longest run of those without a first-try miss in between. */
  bestRun: number;
  decks: Set<string>;
}

/**
 * What each day looked like, from its review logs. A card's first answer of the day is its "first try";
 * flashcards are self-marked, so they neither earn nor break a run.
 */
export function dayActivity(
  logs: Iterable<EarningLog>,
  timeZone?: string,
): Map<string, DayActivity> {
  const out = new Map<string, DayActivity>();
  const runs = new Map<string, number>();
  const tried = new Set<string>();
  for (const log of [...logs].sort((a, b) => a.reviewedAt - b.reviewedAt)) {
    const day = dayKey(log.reviewedAt, timeZone);
    let a = out.get(day);
    if (!a) {
      a = { answers: 0, firstTryCorrect: 0, bestRun: 0, decks: new Set() };
      out.set(day, a);
    }
    a.answers++;
    a.decks.add(log.deckId);
    const key = `${day}|${log.cardId}`;
    if (tried.has(key)) continue;
    tried.add(key);
    if (log.questionKind === 'flashcard') continue;
    if (log.correct && !log.hinted) {
      a.firstTryCorrect++;
      const run = (runs.get(day) ?? 0) + 1;
      runs.set(day, run);
      a.bestRun = Math.max(a.bestRun, run);
    } else {
      runs.set(day, 0);
    }
  }
  return out;
}

const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
/** The Monday that starts the week of `day`. */
export const weekStart = (day: string) => addDays(day, -((weekday(day) + 6) % 7));

function dailyProgress(rule: QuestRule, a: DayActivity | undefined): number {
  if (!a) return 0;
  if (rule.id === 'answers') return a.answers;
  if (rule.id === 'firstTryRun') return a.bestRun;
  return a.decks.size;
}

/** Each streak run as `[firstDay, length]`, in day order. */
function streakRuns(days: ReadonlySet<string>): [string, number][] {
  const runs: [string, number][] = [];
  let previous: string | undefined;
  for (const day of [...days].sort()) {
    const last = runs.at(-1);
    if (last && previous !== undefined && addDays(previous, 1) === day) last[1]++;
    else runs.push([day, 1]);
    previous = day;
  }
  return runs;
}

export interface Earnings {
  answers: number;
  tierBonus: number;
  quests: number;
  total: number;
}

/**
 * Every gem earned so far. Pure and derived, so a restore or a merge import always gives the same
 * number. `streakDays` are the days the streak counts (reviews, starting days and protected days);
 * only rewards that fell on or after `sinceDay` are paid, so history from before gems existed earns nothing.
 */
export function computeEarnings(
  activity: ReadonlyMap<string, DayActivity>,
  streakDays: ReadonlySet<string>,
  sinceDay: string,
): Earnings {
  let answers = 0;
  let tierBonus = 0;
  let quests = 0;
  const weekDays = new Map<string, number>();
  for (const [day, a] of activity) {
    if (day < sinceDay) continue;
    answers += a.firstTryCorrect;
    for (const tier of STREAK_TIERS) {
      if (a.answers >= tier.from) tierBonus += TIER_BONUS[tier.id] ?? 0;
    }
    for (const rule of DAILY_QUESTS) {
      if (dailyProgress(rule, a) >= rule.target) quests += rule.reward;
    }
    if (a.answers > 0) weekDays.set(weekStart(day), (weekDays.get(weekStart(day)) ?? 0) + 1);
  }
  for (const count of weekDays.values()) {
    if (count >= WEEKLY_QUEST.target) quests += WEEKLY_QUEST.reward;
  }
  for (const [start, length] of streakRuns(streakDays)) {
    for (const m of STREAK_MILESTONES) {
      if (length >= m.days && addDays(start, m.days - 1) >= sinceDay) quests += m.reward;
    }
  }
  return { answers, tierBonus, quests, total: answers + tierBonus + quests };
}

export interface QuestStatus {
  id: QuestId | 'streak';
  period: 'daily' | 'weekly' | 'milestone';
  progress: number;
  target: number;
  reward: number;
  done: boolean;
}

/** Today's quests, this week's quest and the next streak milestone, with progress. */
export function questBoard(
  activity: ReadonlyMap<string, DayActivity>,
  today: string,
  streak: number,
): QuestStatus[] {
  const a = activity.get(today);
  const board: QuestStatus[] = DAILY_QUESTS.map((rule) => {
    const progress = dailyProgress(rule, a);
    return { ...rule, progress, done: progress >= rule.target };
  });
  const monday = weekStart(today);
  let studyDays = 0;
  for (let i = 0; i < 7; i++) {
    const day = addDays(monday, i);
    if (day <= today && (activity.get(day)?.answers ?? 0) > 0) studyDays++;
  }
  board.push({
    ...WEEKLY_QUEST,
    progress: studyDays,
    done: studyDays >= WEEKLY_QUEST.target,
  });
  const next = STREAK_MILESTONES.find((m) => m.days > streak);
  if (next) {
    board.push({
      id: 'streak',
      period: 'milestone',
      progress: streak,
      target: next.days,
      reward: next.reward,
      done: false,
    });
  }
  return board;
}
