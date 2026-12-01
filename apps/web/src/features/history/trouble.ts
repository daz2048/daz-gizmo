import type { ReviewLogRow } from '../../db/types.ts';
import { median } from './insights.ts';
import { cappedMs } from './sessions.ts';

export const TROUBLE_WINDOW_DAYS = 30;
export const TROUBLE_LIMIT = 20;
/** One unlucky answer is not a pattern. */
export const TROUBLE_MIN_ANSWERS = 2;
const RECENT_DOTS = 10;

export interface TroubleCard {
  cardId: string;
  deckId: string;
  answers: number;
  wrong: number;
  /** Answers rated Again on a card you had already learned. */
  lapses: number;
  /** 0..1 */
  successRate: number;
  lastSeen: number;
  medianMs: number;
  /** Up to the last ten answers, oldest first: `true` when correct. */
  recent: boolean[];
}

/**
 * The cards you get wrong most. A lapse (forgetting a learned card) weighs as much as a wrong answer again, because
 * it means the card fell out of memory rather than not being learned yet. Ties go to the lower success rate, then
 * to the slower card. `exists` drops cards that were deleted since.
 */
export function troubleCards(
  logs: Iterable<ReviewLogRow>,
  exists: (cardId: string) => boolean = () => true,
  limit = TROUBLE_LIMIT,
): TroubleCard[] {
  const byCard = new Map<string, ReviewLogRow[]>();
  for (const log of logs) {
    const list = byCard.get(log.cardId) ?? [];
    list.push(log);
    byCard.set(log.cardId, list);
  }
  const out: (TroubleCard & { score: number })[] = [];
  for (const [cardId, list] of byCard) {
    if (list.length < TROUBLE_MIN_ANSWERS || !exists(cardId)) continue;
    list.sort((a, b) => a.reviewedAt - b.reviewedAt);
    const wrong = list.filter((l) => !l.correct).length;
    if (wrong === 0) continue;
    const lapses = list.filter((l) => l.state !== 0 && l.rating === 1).length;
    const last = list.at(-1) as ReviewLogRow;
    out.push({
      cardId,
      deckId: last.deckId,
      answers: list.length,
      wrong,
      lapses,
      successRate: (list.length - wrong) / list.length,
      lastSeen: last.reviewedAt,
      medianMs: median(list.map(cappedMs)),
      recent: list.slice(-RECENT_DOTS).map((l) => l.correct),
      score: wrong + lapses,
    });
  }
  out.sort(
    (a, b) =>
      b.score - a.score ||
      a.successRate - b.successRate ||
      b.medianMs - a.medianMs ||
      a.cardId.localeCompare(b.cardId),
  );
  return out.slice(0, limit).map(({ score: _score, ...card }) => card);
}
