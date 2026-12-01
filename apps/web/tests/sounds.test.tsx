import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoundButton } from '../src/features/sounds/SoundButton.tsx';
import {
  pickTrack,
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
  src = '';
  volume = 1;
  preload = '';
  loop = false;
  paused = true;
  playResult: Promise<void> = Promise.resolve();
  constructor() {
    super();
    FakeAudio.last = this;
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
  FakeAudio.last = undefined;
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
