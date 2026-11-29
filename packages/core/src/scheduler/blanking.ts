/** Stability (days) at which a card counts as mature and every highlight is blanked. */
export const MATURE_STABILITY_DAYS = 21;

/**
 * Progressive testing: a brand-new card blanks one highlight, and the number grows with
 * stability until every highlight is blanked for a mature card.
 */
export function blankCount(
  highlightCount: number,
  schedule: { reps: number; stability: number } | undefined,
): number {
  if (highlightCount <= 0) return 0;
  if (!schedule || schedule.reps === 0) return 1;
  const ratio = Math.min(1, Math.max(0, schedule.stability / MATURE_STABILITY_DAYS));
  return Math.min(highlightCount, Math.max(1, Math.ceil(highlightCount * ratio)));
}
