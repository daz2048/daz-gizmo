import type { QuestionMode } from '@julia-studyfox/core';
import type { AppDb } from '../../db/dexie.ts';
import { i18n } from '../../i18n/index.ts';
import { getSetting, setSetting, SETTING_KEYS } from '../../db/repositories/settings.ts';

export interface StudySettings {
  newPerDay: number;
  questionMode: QuestionMode;
  desiredRetention: number;
}

export const DEFAULT_STUDY_SETTINGS: StudySettings = {
  newPerDay: 20,
  questionMode: 'flashcard',
  desiredRetention: 0.9,
};

/** `label` is looked up when read, so it follows the active language. */
export const QUESTION_MODES: { value: QuestionMode; readonly label: string }[] = [
  {
    value: 'flashcard',
    get label() {
      return i18n.t('settings:study.modes.flashcard');
    },
  },
  {
    value: 'mixed',
    get label() {
      return i18n.t('settings:study.modes.mixed');
    },
  },
  {
    value: 'typing',
    get label() {
      return i18n.t('settings:study.modes.typing');
    },
  },
  {
    value: 'multiple_choice',
    get label() {
      return i18n.t('settings:study.modes.multiple_choice');
    },
  },
];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Coerces stored or user-typed values into valid settings. */
export function normaliseStudySettings(
  raw: Partial<Record<keyof StudySettings, unknown>>,
): StudySettings {
  const d = DEFAULT_STUDY_SETTINGS;
  const newPerDay = Number(raw.newPerDay);
  const retention = Number(raw.desiredRetention);
  return {
    newPerDay: Number.isFinite(newPerDay) ? clamp(Math.round(newPerDay), 0, 1000) : d.newPerDay,
    questionMode: QUESTION_MODES.some((m) => m.value === raw.questionMode)
      ? (raw.questionMode as QuestionMode)
      : d.questionMode,
    desiredRetention:
      Number.isFinite(retention) && retention > 0
        ? clamp(retention, 0.7, 0.99)
        : d.desiredRetention,
  };
}

export async function loadStudySettings(db: AppDb): Promise<StudySettings> {
  const [newPerDay, questionMode, desiredRetention] = await Promise.all([
    getSetting<unknown>(db, SETTING_KEYS.newPerDay, undefined),
    getSetting<unknown>(db, SETTING_KEYS.questionMode, undefined),
    getSetting<unknown>(db, SETTING_KEYS.desiredRetention, undefined),
  ]);
  return normaliseStudySettings({ newPerDay, questionMode, desiredRetention });
}

/** Only what this install has saved, so a backup never turns untouched defaults into choices. */
export async function loadSavedStudySettings(db: AppDb): Promise<Partial<StudySettings>> {
  const rows = await db.settings.bulkGet([
    SETTING_KEYS.newPerDay,
    SETTING_KEYS.questionMode,
    SETTING_KEYS.desiredRetention,
  ]);
  const [newPerDay, questionMode, desiredRetention] = rows.map((row) => row?.value);
  const clean = normaliseStudySettings({ newPerDay, questionMode, desiredRetention });
  return {
    ...(newPerDay !== undefined ? { newPerDay: clean.newPerDay } : {}),
    ...(questionMode !== undefined ? { questionMode: clean.questionMode } : {}),
    ...(desiredRetention !== undefined ? { desiredRetention: clean.desiredRetention } : {}),
  };
}

/** Writes the given preferences (coerced to valid values); settings absent from `prefs` stay as they are. */
export async function applyStudySettings(
  db: AppDb,
  prefs: Partial<Record<keyof StudySettings, unknown>>,
): Promise<boolean> {
  const clean = normaliseStudySettings(prefs);
  const writes: Promise<void>[] = [];
  if (prefs.newPerDay !== undefined)
    writes.push(setSetting(db, SETTING_KEYS.newPerDay, clean.newPerDay));
  if (prefs.questionMode !== undefined)
    writes.push(setSetting(db, SETTING_KEYS.questionMode, clean.questionMode));
  if (prefs.desiredRetention !== undefined)
    writes.push(setSetting(db, SETTING_KEYS.desiredRetention, clean.desiredRetention));
  await Promise.all(writes);
  return writes.length > 0;
}

export async function saveStudySettings(
  db: AppDb,
  settings: StudySettings,
): Promise<StudySettings> {
  const clean = normaliseStudySettings(settings);
  await Promise.all([
    setSetting(db, SETTING_KEYS.newPerDay, clean.newPerDay),
    setSetting(db, SETTING_KEYS.questionMode, clean.questionMode),
    setSetting(db, SETTING_KEYS.desiredRetention, clean.desiredRetention),
  ]);
  return clean;
}
