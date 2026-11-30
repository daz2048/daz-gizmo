import { createScheduler, type CardScheduler } from '@julia-studyfox/core';

const cache = new Map<number, Promise<CardScheduler>>();

/** One scheduler per desired-retention value; changing the setting yields a fresh one. */
export function getScheduler(desiredRetention: number): Promise<CardScheduler> {
  let scheduler = cache.get(desiredRetention);
  if (!scheduler) {
    scheduler = createScheduler({ desiredRetention });
    cache.set(desiredRetention, scheduler);
  }
  return scheduler;
}
