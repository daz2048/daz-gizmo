import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SoundIcon } from '../../components/icons.tsx';
import { useToast } from '../../components/Toast.tsx';
import { pickTrack, SOUND_TRACKS, type SoundTrack } from './tracks.ts';

const VOLUME = 0.35;

/**
 * Top-bar toggle that plays a random background sound from `sounds/`, then another when it ends. It never starts on
 * its own (browsers block that, and a quiet room should stay quiet) and is not remembered between visits.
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

  const playNext = (player: HTMLAudioElement) => {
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
    player.addEventListener('ended', () => playNext(player));
    player.addEventListener('error', () => {
      if (player.src) failed();
    });
    audio.current = player;
    return player;
  };

  const toggle = () => {
    const player = element();
    if (playing) {
      player.pause();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    playNext(player);
  };

  const label = playing ? t('topBar.soundOn') : t('topBar.soundOff');
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={playing}
      aria-label={label}
      title={label}
      data-testid="sound-toggle"
      data-track={playing ? current.current?.file : undefined}
      className={`grid size-9 place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-100 pointer-coarse:size-11 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 ${
        playing ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-200'
      } ${className}`}
    >
      <SoundIcon size={18} playing={playing} />
    </button>
  );
}
