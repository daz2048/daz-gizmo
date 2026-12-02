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
import { useShelter } from '../mascots/MascotUmbrella.tsx';
import { RAIN_SOUND_URL } from './tracks.ts';

export const RAIN_SOUND = {
  /** Kept low: it is a hint of the weather, not music. */
  volume: 0.12,
  durationMs: 20_000,
  fadeInMs: 1_500,
  fadeOutMs: 2_500,
  /** A browser that blocks sound until the first click or key press gets this long after landing for one. */
  gestureWindowMs: 60_000,
} as const;

/** Set once the rain sound has played in this tab, so it plays once a visit, not on every page. */
export const RAIN_PLAYED_KEY = 'julia-studyfox.rainSoundPlayed';

const TICK_MS = 100;

/** The volume `elapsed` ms into the rain sound: a fade in, a steady quiet middle and a fade out; 0 once it is over. */
export function rainVolume(elapsed: number): number {
  const { volume, durationMs, fadeInMs, fadeOutMs } = RAIN_SOUND;
  if (elapsed <= 0 || elapsed >= durationMs) return 0;
  const level = Math.min(1, elapsed / fadeInMs, (durationMs - elapsed) / fadeOutMs);
  return Math.round(volume * level * 1000) / 1000;
}

function alreadyPlayed(): boolean {
  try {
    return sessionStorage.getItem(RAIN_PLAYED_KEY) !== null;
  } catch {
    return false;
  }
}

function markPlayed() {
  try {
    sessionStorage.setItem(RAIN_PLAYED_KEY, '1');
  } catch {
    // Without session storage it may play again after a reload; that is all.
  }
}

export interface RainSoundControl {
  playing: boolean;
  /** Stops the rain sound at once; it does not come back this visit. */
  stop: () => void;
}

/**
 * Plays a short, quiet rain sound once a visit while it is raining on the mascot. Browsers block sound until the page
 * is used, so when the first try is refused it waits for the first click or key press within a minute of landing.
 * A click on the sound button itself is never taken as that permission: it means "no sound".
 */
function useRainSound(url: string | undefined): RainSoundControl {
  const raining = useShelter() !== undefined;
  const [playing, setPlaying] = useState(false);
  const landedAt = useRef(Date.now());
  const audio = useRef<HTMLAudioElement | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const stop = useCallback(() => {
    window.clearInterval(timer.current);
    timer.current = undefined;
    audio.current?.pause();
    audio.current = null;
    markPlayed();
    setPlaying(false);
  }, []);

  useEffect(() => {
    if (!raining || !url || alreadyPlayed()) return;
    let cancelled = false;
    const start = () => {
      const player = new Audio(url);
      player.volume = 0;
      return Promise.resolve()
        .then(() => player.play())
        .then(() => {
          if (cancelled || alreadyPlayed()) {
            player.pause();
            return;
          }
          markPlayed();
          audio.current = player;
          setPlaying(true);
          const startedAt = Date.now();
          timer.current = window.setInterval(() => {
            const elapsed = Date.now() - startedAt;
            if (elapsed >= RAIN_SOUND.durationMs) stop();
            else player.volume = rainVolume(elapsed);
          }, TICK_MS);
        });
    };
    const onGesture = (event: Event) => {
      removeListeners();
      if (cancelled || Date.now() - landedAt.current > RAIN_SOUND.gestureWindowMs) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-testid="sound-toggle"]')) {
        markPlayed();
        return;
      }
      void start().catch(() => undefined);
    };
    const removeListeners = () => {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    };
    start().catch(() => {
      if (cancelled) return;
      window.addEventListener('pointerdown', onGesture, true);
      window.addEventListener('keydown', onGesture, true);
    });
    return () => {
      cancelled = true;
      removeListeners();
    };
  }, [raining, url, stop]);

  useEffect(
    () => () => {
      window.clearInterval(timer.current);
      audio.current?.pause();
    },
    [],
  );

  return useMemo(() => ({ playing, stop }), [playing, stop]);
}

const RainSoundContext = createContext<RainSoundControl | null>(null);

export function RainSoundProvider({
  children,
  url = RAIN_SOUND_URL,
}: {
  children: ReactNode;
  url?: string | undefined;
}) {
  const control = useRainSound(url);
  return <RainSoundContext.Provider value={control}>{children}</RainSoundContext.Provider>;
}

/** The rain sound's state for the sound button; null outside the app shell. */
export const useRainSoundControl = () => useContext(RainSoundContext);
