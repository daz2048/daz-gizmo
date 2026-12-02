import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { APPEARANCE_KEY } from '../src/features/appearance/appearance.ts';
import {
  RAIN_PLAYED_KEY,
  RAIN_SOUND,
  RainSoundProvider,
  rainVolume,
} from '../src/features/sounds/RainSound.tsx';
import { SoundButton } from '../src/features/sounds/SoundButton.tsx';
import {
  pickTrack,
  RAIN_SOUND_URL,
  readSoundMetadata,
  SOUND_TRACKS,
  type SoundTrack,
} from '../src/features/sounds/tracks.ts';
import { renderWithApp } from './render.tsx';

const SOUNDS_DIR = join(__dirname, '../../../sounds');
const AUDIO = /\.(mp3|ogg|opus|m4a|wav)$/;
const MAX_BYTES = 1_000_000;
const ORIGINAL_MUSIC_MAX_BYTES = 4_800_000;

const track = (file: string): SoundTrack => ({ file, name: file, url: `/sounds/${file}` });

/** A silent stand-in for the browser's audio element, so no test ever plays sound. */
class FakeAudio extends EventTarget {
  static last: FakeAudio | undefined;
  static made: FakeAudio[] = [];
  src = '';
  volume = 1;
  preload = '';
  loop = false;
  paused = true;
  playResult: Promise<void> = Promise.resolve();
  constructor(src = '') {
    super();
    this.src = src;
    FakeAudio.last = this;
    FakeAudio.made.push(this);
  }
  play() {
    this.paused = false;
    return this.playResult;
  }
  pause() {
    this.paused = true;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  FakeAudio.last = undefined;
  FakeAudio.made = [];
  localStorage.clear();
  sessionStorage.clear();
});

describe('the sounds folder', () => {
  it('lists every file with a name, credit and licence, in a format browsers play, and small', () => {
    const files = readdirSync(SOUNDS_DIR).filter((f) => AUDIO.test(f));
    const metadata = readSoundMetadata(
      JSON.parse(readFileSync(join(SOUNDS_DIR, 'sounds.json'), 'utf8')),
    );
    expect(files.length).toBeGreaterThan(0);
    expect(Object.keys(metadata).sort()).toEqual([...files].sort());
    for (const file of files) {
      const limit = file === 'music.opus' ? ORIGINAL_MUSIC_MAX_BYTES : MAX_BYTES;
      expect(statSync(join(SOUNDS_DIR, file)).size, file).toBeLessThanOrEqual(limit);
    }
    expect(SOUND_TRACKS.map((t) => t.file)).toEqual([...files].sort());
  });

  it('lists the weather sounds separately, small, and keeps them out of the background playlist', () => {
    const dir = join(SOUNDS_DIR, 'weather');
    const files = readdirSync(dir).filter((f) => AUDIO.test(f));
    const metadata = readSoundMetadata(
      JSON.parse(readFileSync(join(SOUNDS_DIR, 'sounds.json'), 'utf8')),
      'weather',
    );
    expect(Object.keys(metadata).sort()).toEqual([...files].sort());
    for (const file of files)
      expect(statSync(join(dir, file)).size, file).toBeLessThanOrEqual(MAX_BYTES);
    expect(RAIN_SOUND_URL).toMatch(/rain/);
    expect(SOUND_TRACKS.some((t) => t.file === 'rain.mp3')).toBe(false);
  });

  it('picks a random track, never the one that just played when there is a choice', () => {
    const tracks = ['a.mp3', 'b.mp3', 'c.mp3'].map(track);
    expect(pickTrack(tracks, undefined, () => 0.99)?.file).toBe('c.mp3');
    for (let r = 0; r < 1; r += 0.1)
      expect(pickTrack(tracks, tracks[1], () => r)?.file).not.toBe('b.mp3');
    expect(pickTrack([track('only.mp3')], track('only.mp3'), () => 0.5)?.file).toBe('only.mp3');
    expect(pickTrack([], undefined)).toBeUndefined();
  });
});

describe('<SoundButton>', () => {
  const tracks = ['a.mp3', 'b.mp3'].map(track);

  it('loops a track until stopped, then picks a different track when restarted', async () => {
    vi.stubGlobal('Audio', FakeAudio);
    renderWithApp(<SoundButton tracks={tracks} />);
    const button = screen.getByRole('button', { name: 'Play a calming background sound' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(FakeAudio.last).toBeUndefined();

    await act(async () => fireEvent.click(button));
    const audio = FakeAudio.last!;
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Stop the background sound');
    expect(audio.paused).toBe(false);
    expect(audio.volume).toBeLessThan(1);
    expect(audio.loop).toBe(true);
    const first = audio.src;
    expect(tracks.map((t) => t.url)).toContain(first);

    await act(async () => audio.dispatchEvent(new Event('ended')));
    expect(audio.src).toBe(first);

    await act(async () => fireEvent.click(button));
    expect(audio.paused).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('false');

    await act(async () => fireEvent.click(button));
    expect(audio.paused).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(audio.src).not.toBe(first);
  });

  it('turns itself off and says so when the browser refuses to play', async () => {
    class RefusingAudio extends FakeAudio {
      override playResult = Promise.reject(new Error('NotAllowedError'));
    }
    vi.stubGlobal('Audio', RefusingAudio);
    renderWithApp(<SoundButton tracks={tracks} />);
    const button = screen.getByTestId('sound-toggle');
    await act(async () => fireEvent.click(button));
    expect(await screen.findByText(/The sound could not be played/)).toBeTruthy();
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('is absent when there are no sounds', () => {
    renderWithApp(<SoundButton tracks={[]} />);
    expect(screen.queryByTestId('sound-toggle')).toBeNull();
  });
});

describe('the rain sound', () => {
  const RAIN = '/sounds/weather/rain.mp3';
  const tracks = ['a.mp3'].map(track);
  const weather = (scene: string) =>
    localStorage.setItem(
      APPEARANCE_KEY,
      JSON.stringify({ version: 2, liveWeather: false, background: 'scenery', scene }),
    );
  const app = () =>
    renderWithApp(
      <RainSoundProvider url={RAIN}>
        <SoundButton tracks={tracks} />
      </RainSoundProvider>,
    );
  const rainPlayers = () => FakeAudio.made.filter((a) => a.src === RAIN);
  const flush = () => act(async () => undefined);

  it('fades in, stays quiet and fades out over twenty seconds', () => {
    expect(rainVolume(0)).toBe(0);
    expect(rainVolume(RAIN_SOUND.fadeInMs / 2)).toBeCloseTo(RAIN_SOUND.volume / 2, 2);
    expect(rainVolume(10_000)).toBe(RAIN_SOUND.volume);
    expect(RAIN_SOUND.volume).toBeLessThanOrEqual(0.15);
    expect(rainVolume(RAIN_SOUND.durationMs - 500)).toBeLessThan(RAIN_SOUND.volume);
    expect(rainVolume(RAIN_SOUND.durationMs)).toBe(0);
  });

  it('plays once a visit while it rains, quietly, and stops by itself after twenty seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.stubGlobal('Audio', FakeAudio);
    weather('drizzle');
    const { unmount } = app();
    await flush();
    const [player] = rainPlayers();
    expect(player?.paused).toBe(false);
    const button = screen.getByTestId('sound-toggle');
    expect(button.dataset['rainSound']).toBe('playing');
    expect(button.getAttribute('aria-label')).toBe('Stop the rain sound');
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(player?.volume).toBe(RAIN_SOUND.volume);
    await act(async () => vi.advanceTimersByTime(10_100));
    expect(player?.paused).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(sessionStorage.getItem(RAIN_PLAYED_KEY)).not.toBeNull();

    unmount();
    app();
    await flush();
    expect(rainPlayers()).toHaveLength(1);
  });

  it('stays quiet when it is not raining', async () => {
    vi.stubGlobal('Audio', FakeAudio);
    weather('clear');
    app();
    await flush();
    expect(rainPlayers()).toHaveLength(0);
  });

  it('stops at a press of the sound button, without starting the music', async () => {
    vi.stubGlobal('Audio', FakeAudio);
    weather('rain');
    app();
    await flush();
    const button = screen.getByTestId('sound-toggle');
    await act(async () => fireEvent.click(button));
    expect(rainPlayers()[0]?.paused).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(FakeAudio.made).toHaveLength(1);
  });

  it('when the browser blocks it, waits for the first click, but never takes a press of the sound button as one', async () => {
    let refusals = 1;
    class OnceRefusingAudio extends FakeAudio {
      override play() {
        if (refusals-- > 0) return Promise.reject(new Error('NotAllowedError'));
        return super.play();
      }
    }
    vi.stubGlobal('Audio', OnceRefusingAudio);
    weather('storm');
    const first = app();
    await flush();
    expect(rainPlayers().every((a) => a.paused)).toBe(true);
    await act(async () => fireEvent.pointerDown(document.body));
    await flush();
    expect(rainPlayers().at(-1)?.paused).toBe(false);
    first.unmount();

    sessionStorage.clear();
    FakeAudio.made = [];
    refusals = 1;
    app();
    await flush();
    await act(async () => fireEvent.pointerDown(screen.getByTestId('sound-toggle')));
    await flush();
    expect(rainPlayers().every((a) => a.paused)).toBe(true);
    expect(sessionStorage.getItem(RAIN_PLAYED_KEY)).not.toBeNull();
  });
});
