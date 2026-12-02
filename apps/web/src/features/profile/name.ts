import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '../../components/DbContext.tsx';
import type { AppDb } from '../../db/dexie.ts';
import { getSetting, setSetting, SETTING_KEYS } from '../../db/repositories/settings.ts';

export const NAME_LIMITS = {
  /** The longest name that is kept, in characters as people count them (an emoji is one). */
  max: 40,
  /** How much of it the sidebar and Home show before "…". */
  shown: 12,
} as const;

/** Shown until a name is set. */
export const DEFAULT_NAME = 'Julia';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const graphemes = (text: string) => Array.from(segmenter.segment(text), (s) => s.segment);

/** Control and text-direction characters, which could hide text or flip the rest of the line. */
const UNSAFE = /[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu;

export const nameLength = (text: string) => graphemes(text).length;

/** A name as it is kept: no control characters, single spaces, at most `NAME_LIMITS.max` characters. Empty means "no name". */
export function cleanName(raw: string): string {
  const tidy = raw.replace(UNSAFE, '').replace(/\s+/g, ' ').trim();
  return graphemes(tidy).slice(0, NAME_LIMITS.max).join('').trim();
}

/** The name shortened for tight places, never cutting an emoji or accented letter in half. */
export function shortName(name: string, limit: number = NAME_LIMITS.shown): string {
  const parts = graphemes(name);
  return parts.length <= limit ? name : `${parts.slice(0, limit).join('').trimEnd()}…`;
}

/** The first character, upper-cased, for the round avatar. */
export const initialOf = (name: string) => (graphemes(name)[0] ?? '').toLocaleUpperCase();

export async function getProfileName(db: AppDb): Promise<string | undefined> {
  const stored = await getSetting<unknown>(db, SETTING_KEYS.profileName, undefined);
  if (typeof stored !== 'string') return undefined;
  return cleanName(stored) || undefined;
}

/** Saves a cleaned name, or forgets it when nothing is left. */
export async function setProfileName(db: AppDb, raw: string): Promise<string | undefined> {
  const name = cleanName(raw);
  if (name) await setSetting(db, SETTING_KEYS.profileName, name);
  else await db.settings.delete(SETTING_KEYS.profileName);
  return name || undefined;
}

export interface DisplayName {
  /** The saved name, or the default. */
  name: string;
  /** Shortened for the sidebar and Home. */
  short: string;
  initial: string;
  /** Whether the person set it themselves. */
  custom: boolean;
}

export function displayName(saved: string | undefined): DisplayName {
  const name = saved ?? DEFAULT_NAME;
  return { name, short: shortName(name), initial: initialOf(name), custom: saved !== undefined };
}

/** The name to show; the default while the database loads. */
export function useDisplayName(): DisplayName {
  const db = useDb();
  const saved = useLiveQuery(() => getProfileName(db), [db]);
  return displayName(saved);
}
