import { describe, expect, it } from 'vitest';
import { ScheduleSchema, createScheduler } from '../src/index.ts';
import { NOW } from './fixtures.ts';

const DAY = 86_400_000;

describe('scheduler wrapper', async () => {
  const scheduler = await createScheduler();

  it('creates a valid new schedule that is due immediately', () => {
    const s = scheduler.newSchedule('c1', NOW);
    expect(ScheduleSchema.safeParse(s).success).toBe(true);
    expect(s).toMatchObject({ cardId: 'c1', state: 0, reps: 0, due: NOW, lastReview: null });
  });

  it('schedules a good review into the future and survives JSON storage', () => {
    const first = scheduler.review(scheduler.newSchedule('c1', NOW), 3, NOW);
    expect(first.stateBefore).toBe(0);
    expect(first.schedule.reps).toBe(1);
    expect(first.schedule.due).toBeGreaterThan(NOW);
    expect(first.schedule.lastReview).toBe(NOW);

    const stored = JSON.parse(JSON.stringify(first.schedule));
    expect(ScheduleSchema.safeParse(stored).success).toBe(true);
    const later = NOW + Math.ceil(first.schedule.scheduledDays) * DAY;
    const second = scheduler.review(stored, 3, later);
    expect(second.schedule.reps).toBe(2);
    expect(second.schedule.stability).toBeGreaterThan(first.schedule.stability);
  });

  it('accepts schedules stored without a fast stability (e.g. imported data)', () => {
    const reviewed = scheduler.review(scheduler.newSchedule('c1', NOW), 3, NOW).schedule;
    const legacy = { ...reviewed, stabilityFast: 0 };
    expect(() => scheduler.review(legacy, 3, reviewed.due)).not.toThrow();
    expect(scheduler.preview(legacy, reviewed.due)[3].due).toBeGreaterThan(reviewed.due);
  });

  it('counts a lapse when a review card is forgotten', () => {
    let s = scheduler.review(scheduler.newSchedule('c1', NOW), 3, NOW).schedule;
    s = scheduler.review(s, 3, s.due).schedule;
    const lapsed = scheduler.review(s, 1, s.due + DAY).schedule;
    expect(lapsed.lapses).toBeGreaterThan(s.lapses);
    expect(lapsed.due - (s.due + DAY)).toBeLessThan(s.due - NOW);
  });

  it('previews intervals that grow from Again to Easy without mutating state', () => {
    const base = scheduler.newSchedule('c1', NOW);
    const snapshot = JSON.stringify(base);
    const p = scheduler.preview(base, NOW);
    expect(p[1].due).toBeLessThanOrEqual(p[3].due);
    expect(p[3].due).toBeLessThanOrEqual(p[4].due);
    expect(JSON.stringify(base)).toBe(snapshot);
  });

  it('reports recall probability that decays over time', () => {
    const s = scheduler.review(scheduler.newSchedule('c1', NOW), 3, NOW).schedule;
    const soon = scheduler.retrievability(s, NOW + DAY);
    const late = scheduler.retrievability(s, NOW + 60 * DAY);
    expect(soon).toBeGreaterThan(late);
    expect(soon).toBeLessThanOrEqual(1);
    expect(late).toBeGreaterThanOrEqual(0);
  });
});
