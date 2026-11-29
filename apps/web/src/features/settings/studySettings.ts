import type { QuestionMode } from '@daz-gizmo/core';
import type { AppDb } from '../../db/dexie.ts';
import { getSetting, setSetting, SETTING_KEYS } from '../../db/repositories/settings.ts';

export interface StudySettings {
  newPerDay: number;
  questionMode: QuestionMode;
  desiredRetention: number;
}

export const DEFAULT_STUDY_SETTINGS: StudySettings = {
  newPerDay: 20,
  questionMode: 'mixed',
  desiredRetention: 0.9,
};

export const QUESTION_MODES: { value: QuestionMode; label: string }[] = [
  { value: 'mixed', label: 'Mixed (typing and multiple choice)' },
  { value: 'typing', label: 'Typing' },
  { value: 'multiple_choice', label: 'Multiple choice' },
  { value: 'flashcard', label: 'Flashcards only' },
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
