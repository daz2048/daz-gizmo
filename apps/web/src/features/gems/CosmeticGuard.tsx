import { useEffect } from 'react';
import { useDb } from '../../components/DbContext.tsx';
import { useAppearance } from '../appearance/AppearanceContext.tsx';
import { DEFAULT_DARK_PALETTE, DEFAULT_LIGHT_PALETTE } from '../appearance/palettes.ts';
import { useMascotChoice } from '../mascots/Mascot.tsx';
import { DEFAULT_UMBRELLA } from '../mascots/umbrellas.ts';
import { isPaletteLocked, isUmbrellaLocked } from './cosmetics.ts';
import { useLedger } from './hooks.ts';
import { settleLockedMascot } from './wallet.ts';

/**
 * Falls back to the default palette, umbrella or mascot when the chosen one is not owned here, e.g. after restoring a
 * backup from before it was bought. Renders nothing.
 */
export function CosmeticGuard() {
  const db = useDb();
  const ledger = useLedger();
  const mascot = useMascotChoice();
  const { appearance, update } = useAppearance();
  useEffect(() => {
    if (!ledger) return;
    const fix: Parameters<typeof update>[0] = {};
    if (isPaletteLocked(appearance.lightPalette, ledger.owned)) {
      fix.lightPalette = DEFAULT_LIGHT_PALETTE;
    }
    if (isPaletteLocked(appearance.darkPalette, ledger.owned)) {
      fix.darkPalette = DEFAULT_DARK_PALETTE;
    }
    if (isUmbrellaLocked(appearance.umbrella, ledger.owned)) {
      fix.umbrella = DEFAULT_UMBRELLA;
    }
    if (Object.keys(fix).length > 0) update(fix);
  }, [ledger, appearance.lightPalette, appearance.darkPalette, appearance.umbrella, update]);
  useEffect(() => {
    if (!ledger || mascot === undefined) return;
    void settleLockedMascot(db, Date.now()).catch(() => undefined);
  }, [db, ledger, mascot]);
  return null;
}
