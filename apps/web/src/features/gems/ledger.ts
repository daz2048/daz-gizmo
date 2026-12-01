import type { AppDb } from '../../db/dexie.ts';
import type { GemLedgerRow } from '../../db/types.ts';
import { POWER_UPS, SEED_ID, type PowerUp } from './rules.ts';

export type Protection = 'freeze' | 'repair';

export interface LedgerSummary {
  /** Sum of every stored change: the starting grant, minus what was spent, plus chest gems. */
  gems: number;
  inventory: Record<PowerUp, number>;
  /** Cosmetic ids owned. */
  owned: Set<string>;
  /** Streak days covered by a freeze or a repair. */
  protectedDays: Map<string, Protection>;
  /** When gems started here; nothing before that day earns. */
  seedAt: number | undefined;
}

const isPowerUp = (item: string | undefined): item is PowerUp =>
  (POWER_UPS as readonly string[]).includes(item ?? '');

export function summariseLedger(rows: Iterable<GemLedgerRow>): LedgerSummary {
  const out: LedgerSummary = {
    gems: 0,
    inventory: { freeze: 0, repair: 0, hint: 0 },
    owned: new Set(),
    protectedDays: new Map(),
    seedAt: undefined,
  };
  for (const row of rows) {
    out.gems += row.gems;
    if (row.id === SEED_ID) out.seedAt = row.at;
    if (isPowerUp(row.item)) {
      out.inventory[row.item] += row.qty ?? 0;
      if (row.kind === 'use' && row.day && row.item !== 'hint') {
        out.protectedDays.set(row.day, row.item);
      }
    } else if (row.item && (row.qty ?? 0) > 0) {
      out.owned.add(row.item);
    }
  }
  return out;
}

export async function loadProtectedDays(db: AppDb): Promise<Map<string, Protection>> {
  return summariseLedger(await db.gemLedger.where('kind').equals('use').toArray()).protectedDays;
}
