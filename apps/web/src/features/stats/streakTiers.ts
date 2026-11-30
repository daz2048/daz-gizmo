/** Gem tiers, named after what a day of reviewing earns. Derived from the day's review count; nothing is stored. */
export const STREAK_TIERS = [
  { id: 'flame', from: 1 },
  { id: 'topaz', from: 25 },
  { id: 'sapphire', from: 50 },
  { id: 'amethyst', from: 100 },
  { id: 'pearl', from: 165 },
] as const;

export type StreakTier = (typeof STREAK_TIERS)[number]['id'];

/** The tier a day with `count` reviews reached, or `undefined` for a day without reviews. */
export function dayTier(count: number): StreakTier | undefined {
  return STREAK_TIERS.findLast((t) => count >= t.from)?.id;
}

export interface TierProgress {
  tier: StreakTier | undefined;
  next: { id: StreakTier; remaining: number } | undefined;
  /** 0..1 progress from the current tier to the next; 1 at the top tier. */
  fraction: number;
}

export function tierProgress(count: number): TierProgress {
  const tier = dayTier(count);
  const index = STREAK_TIERS.findIndex((t) => t.id === tier);
  const next = STREAK_TIERS[index + 1];
  if (!next) return { tier, next: undefined, fraction: 1 };
  const from = STREAK_TIERS[index]?.from ?? 0;
  return {
    tier,
    next: { id: next.id, remaining: next.from - count },
    fraction: Math.min(1, Math.max(0, (count - from) / (next.from - from))),
  };
}
