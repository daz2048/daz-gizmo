/**
 * Background sounds are the audio files in the repo-root `sounds/` folder, found at build time (the app is static, so
 * nothing can list a folder at runtime). Add a file and an entry in `sounds/sounds.json`; no code change is needed.
 */
export interface SoundTrack {
  /** The file name, e.g. `brown-noise.mp3`. */
  file: string;
  name: string;
  url: string;
}

export interface SoundMetadata {
  name: string;
  credit: string;
  licence: string;
}

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

export function isSoundMetadata(value: unknown): value is SoundMetadata {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return nonEmpty(m['name']) && nonEmpty(m['credit']) && nonEmpty(m['licence']);
}

/**
 * A map of `sounds/sounds.json`, keeping only well-formed entries: `sounds` lists the background tracks, `weather` the
 * sounds in `sounds/weather/` that play by themselves for the weather (never part of the background playlist).
 */
export function readSoundMetadata(
  json: unknown,
  section: 'sounds' | 'weather' = 'sounds',
): Record<string, SoundMetadata> {
  const map = (json as Record<string, unknown> | null)?.[section];
  if (typeof map !== 'object' || map === null) return {};
  return Object.fromEntries(Object.entries(map).filter(([, v]) => isSoundMetadata(v)));
}

const files = import.meta.glob('../../../../../sounds/*.{mp3,ogg,opus,m4a,wav}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const metadataFiles = import.meta.glob('../../../../../sounds/sounds.json', {
  eager: true,
  import: 'default',
});

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

function loadTracks(): SoundTrack[] {
  const metadata = readSoundMetadata(Object.values(metadataFiles)[0]);
  return Object.entries(files)
    .map(([path, url]) => {
      const file = fileName(path);
      return { file, name: metadata[file]?.name ?? file.replace(/\.[^.]+$/, ''), url };
    })
    .sort((a, b) => a.file.localeCompare(b.file));
}

export const SOUND_TRACKS: readonly SoundTrack[] = loadTracks();

/** A random track, never the one just played when there is a choice. */
export function pickTrack(
  tracks: readonly SoundTrack[],
  previous: SoundTrack | undefined,
  random: () => number = Math.random,
): SoundTrack | undefined {
  const pool = tracks.length > 1 ? tracks.filter((t) => t.file !== previous?.file) : tracks;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

const weatherFiles = import.meta.glob('../../../../../sounds/weather/*.{mp3,ogg,opus,m4a,wav}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

/** The short rain sound played once a visit when it rains, or undefined when the file is missing. */
export const RAIN_SOUND_URL: string | undefined = Object.entries(weatherFiles).find(
  ([path]) => fileName(path) === 'rain.mp3',
)?.[1];
