import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '../../components/DbContext.tsx';
import { useTick } from '../../lib/hooks.ts';
import { summariseLedger, type LedgerSummary } from './ledger.ts';
import { loadGemsEnabled, loadWallet, type Wallet } from './wallet.ts';

/** The live wallet; refreshes when reviews or the ledger change and once a minute for the date. */
export function useWallet(): Wallet | undefined {
  const db = useDb();
  const tick = useTick(60_000);
  return useLiveQuery(() => loadWallet(db, Date.now()), [db, tick]);
}

/** Only the stored part (inventory, owned looks): cheap enough for every page that needs it. */
export function useLedger(): LedgerSummary | undefined {
  const db = useDb();
  return useLiveQuery(async () => summariseLedger(await db.gemLedger.toArray()), [db]);
}

/** `undefined` while loading, so callers can avoid flashing gem UI that is switched off. */
export function useGemsEnabled(): boolean | undefined {
  const db = useDb();
  return useLiveQuery(() => loadGemsEnabled(db), [db]);
}
