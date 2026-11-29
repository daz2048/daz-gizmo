import type { KillSwitch } from '../guard.ts';

export interface ScrollSample {
  height: number;
  atBottom: boolean;
  responses: number;
}

/** Settled = at the bottom with neither height nor response count changing for `patience` rounds. */
export function hasSettled(samples: ScrollSample[], patience = 3): boolean {
  if (samples.length < patience) return false;
  const tail = samples.slice(-patience);
  const [first] = tail;
  return tail.every(
    (s) => s.atBottom && s.height === first?.height && s.responses === first.responses,
  );
}

export interface ScrollDeps {
  /** Scrolls one step and reports the scroll container's state. */
  step: () => Promise<{ height: number; atBottom: boolean }>;
  responseCount: () => number;
  pause: () => Promise<void>;
  killSwitch: KillSwitch;
  maxScrolls: number;
  patience?: number;
}

/** Scrolls like a reader until nothing new loads; bounded by `maxScrolls`. */
export async function scrollUntilSettled(
  deps: ScrollDeps,
): Promise<{ rounds: number; settled: boolean }> {
  const samples: ScrollSample[] = [];
  for (let round = 1; round <= deps.maxScrolls; round++) {
    deps.killSwitch.assertOk();
    const { height, atBottom } = await deps.step();
    await deps.pause();
    deps.killSwitch.assertOk();
    samples.push({ height, atBottom, responses: deps.responseCount() });
    if (hasSettled(samples, deps.patience)) return { rounds: round, settled: true };
  }
  return { rounds: deps.maxScrolls, settled: false };
}
