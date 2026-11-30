import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { browserStorage } from '../theme/theme.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import { applyAppearance, readAppearance, writeAppearance, type Appearance } from './appearance.ts';

interface AppearanceState {
  appearance: Appearance;
  update: (changes: Partial<Omit<Appearance, 'version'>>) => void;
}

const AppearanceContext = createContext<AppearanceState | null>(null);

/** Needs `ThemeProvider` above it: the palette shown depends on whether the resolved theme is light or dark. */
export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { resolved } = useTheme();
  const [appearance, setAppearance] = useState<Appearance>(() => {
    const stored = readAppearance(browserStorage());
    applyAppearance(stored, resolved);
    return stored;
  });

  useEffect(() => applyAppearance(appearance, resolved), [appearance, resolved]);

  const update = useCallback((changes: Partial<Omit<Appearance, 'version'>>) => {
    setAppearance((current) => {
      const next = { ...current, ...changes };
      writeAppearance(browserStorage(), next);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ appearance, update }), [appearance, update]);
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance(): AppearanceState {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error('useAppearance needs an AppearanceProvider');
  return value;
}
