import i18n from 'i18next';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useToast } from '../../components/Toast.tsx';
import { fixedEnglish } from '../../i18n/fixedEnglish.ts';
import { applyLanguage, currentLanguage } from '../../i18n/index.ts';
import { safeStorage, writeLanguage } from '../../i18n/language.ts';
import { DEFAULT_LANGUAGE, languageInfo, type LanguageCode } from '../../i18n/languages.ts';
import { KeepLanguageDialog } from './KeepLanguageDialog.tsx';

export interface PendingLanguage {
  /** The language that comes back if the change is not kept. */
  from: LanguageCode;
  to: LanguageCode;
}

interface LanguageState {
  /** What the app shows right now (may be a trial that is not saved yet). */
  language: LanguageCode;
  /** True while the "Keep this language?" countdown is open. */
  trial: boolean;
  /** Switches the language. Anything but English is a trial until it is kept. */
  choose: (next: LanguageCode) => Promise<void>;
}

const LanguageContext = createContext<LanguageState | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [language, setLanguage] = useState<LanguageCode>(currentLanguage);
  const [pending, setPending] = useState<PendingLanguage | null>(null);
  // The language that is saved on this device; a trial never overwrites it until it is kept.
  const saved = useRef<LanguageCode>(currentLanguage());
  const busy = useRef(false);

  useEffect(() => {
    const sync = () => setLanguage(currentLanguage());
    i18n.on('languageChanged', sync);
    return () => i18n.off('languageChanged', sync);
  }, []);

  const choose = useCallback(
    async (next: LanguageCode) => {
      if (busy.current || pending || next === currentLanguage()) return;
      busy.current = true;
      const from = saved.current;
      try {
        await applyLanguage(next);
      } catch {
        toast(fixedEnglish.loadFailed(languageInfo(currentLanguage())), 'error');
        return;
      } finally {
        busy.current = false;
      }
      if (next === DEFAULT_LANGUAGE) {
        writeLanguage(safeStorage(), next);
        saved.current = next;
      } else {
        setPending({ from, to: next });
      }
    },
    [pending, toast],
  );

  const keep = useCallback(() => {
    if (!pending) return;
    writeLanguage(safeStorage(), pending.to);
    saved.current = pending.to;
    setPending(null);
  }, [pending]);

  const revert = useCallback(() => {
    if (!pending) return;
    setPending(null);
    void applyLanguage(pending.from);
  }, [pending]);

  const value = useMemo(
    () => ({ language, trial: pending !== null, choose }),
    [language, pending, choose],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
      {pending && <KeepLanguageDialog pending={pending} onKeep={keep} onRevert={revert} />}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageState {
  const value = useContext(LanguageContext);
  if (!value) throw new Error('useLanguage needs a LanguageProvider');
  return value;
}
