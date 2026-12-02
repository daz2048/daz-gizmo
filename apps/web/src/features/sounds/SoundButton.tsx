import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SoundIcon } from '../../components/icons.tsx';
import { useToast } from '../../components/Toast.tsx';
import { useRainSoundControl } from './RainSound.tsx';
import { pickTrack, SOUND_TRACKS, type SoundTrack } from './tracks.ts';

const VOLUME = 0.35;

/**
 * Top-bar toggle that loops a random background sound from `sounds/`. Background sound never starts on its own and is
 * not remembered between visits. The only sound that does start by itself is the short, quiet rain sound
 * (`RainSound.tsx`); while it plays this button shows it, and pressing it stops the rain without starting music.
 */
export function SoundButton({
  className = '',
  tracks = SOUND_TRACKS,
}: {
  className?: string;
  tracks?: readonly SoundTrack[];
}) {
  const { t } = useTranslation('shell');
  const toast = useToast();
  const audio = useRef<HTMLAudioElement | null>(null);
  const current = useRef<SoundTrack | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const rain = useRainSoundControl();
  const raining = rain?.playing === true;

  useEffect(
    () => () => {
      audio.current?.pause();
      audio.current = null;
    },
    [],
  );

  if (tracks.length === 0) return null;

  const failed = () => {
    audio.current?.pause();
    setPlaying(false);
    toast(t('topBar.soundFailed'), 'error');
  };

  const playRandom = (player: HTMLAudioElement) => {
    const next = pickTrack(tracks, current.current);
    if (!next) return;
    current.current = next;
    player.src = next.url;
    player.play().catch(failed);
  };

  const element = () => {
    if (audio.current) return audio.current;
    const player = new Audio();
    player.preload = 'none';
    player.volume = VOLUME;
    player.loop = true;
    player.addEventListener('error', () => {
      if (player.src) failed();
    });
    audio.current = player;
    return player;
  };

  const toggle = () => {
    if (raining) {
      rain.stop();
      return;
    }
    const player = element();
    if (playing) {
      player.pause();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    playRandom(player);
  };

  const on = playing || raining;
  const label = raining
    ? t('topBar.rainSoundOn')
    : playing
      ? t('topBar.soundOn')
      : t('topBar.soundOff');
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={on}
      aria-label={label}
      title={label}
      data-testid="sound-toggle"
      data-track={playing ? current.current?.file : undefined}
      data-rain-sound={raining ? 'playing' : undefined}
      className={`grid size-9 place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-100 pointer-coarse:size-11 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 ${
        on ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-200'
      } ${className}`}
    >
      <SoundIcon size={18} playing={on} />
    </button>
  );
}
