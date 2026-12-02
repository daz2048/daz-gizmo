export type SceneId =
  | 'clear'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy-rain'
  | 'snow'
  | 'storm';
export const SCENES: readonly SceneId[] = [
  'clear',
  'partly-cloudy',
  'cloudy',
  'fog',
  'drizzle',
  'rain',
  'heavy-rain',
  'snow',
  'storm',
];

/** Any scene with rain falling, from drizzle to a storm. */
export const isRainyScene = (scene: SceneId | undefined): boolean =>
  scene === 'drizzle' || scene === 'rain' || scene === 'heavy-rain' || scene === 'storm';

/** With fresh live weather the scene follows it; otherwise it is the one picked by hand. */
export const sceneShown = (live: SceneId | undefined, chosen: SceneId): SceneId => live ?? chosen;

export type SkyStage = 'dawn' | 'day' | 'sunset' | 'dusk' | 'night';
/** A time of day picked by hand; "live" follows the clock (and, with live weather, the sun at the chosen place). */
export type TimeOfDay = 'live' | 'day' | 'dusk' | 'night' | 'dawn';
export const TIMES_OF_DAY: readonly TimeOfDay[] = ['live', 'day', 'dusk', 'night', 'dawn'];

/** Sunrise and sunset as Unix seconds. */
export interface SolarPeriod {
  sunrise: number;
  sunset: number;
}

export interface Sky {
  stage: SkyStage;
  /** 0 (night) to 1 (full day). */
  light: number;
  /** 0 to 0.65: how much of the dawn/sunset glow shows. */
  twilight: number;
  sun: boolean;
  /** The sun's place on its arc: percent from the left, and percent from the top plus extra pixels. */
  sunPosition: { x: number; yPercent: number; yPx: number } | null;
  day: boolean;
}

/** The light changes over this long before and after each sunrise and sunset. */
const RAMP_SECONDS = 45 * 60;

/**
 * The sky from sunrise and sunset periods (yesterday, today, tomorrow) and the provider's own day/night flag.
 * With no periods (polar day or night, or no data) it falls back to `isDay`.
 */
export function computeSky(now: number, periods: readonly SolarPeriod[], isDay: boolean): Sky {
  const period = periods.find(({ sunrise, sunset }) => now >= sunrise && now <= sunset);
  const betweenDays =
    periods.some(({ sunset }) => sunset < now) && periods.some(({ sunrise }) => sunrise > now);
  const event = periods
    .flatMap(({ sunrise, sunset }) => [
      { time: sunrise, type: 'dawn' as const },
      { time: sunset, type: 'sunset' as const },
    ])
    .find((item) => Math.abs(now - item.time) <= RAMP_SECONDS);
  const day = Boolean(period) || (!betweenDays && isDay);
  let light = day ? 1 : 0;
  let twilight = 0;
  let stage: SkyStage = day ? 'day' : 'night';
  if (periods.length === 0) {
    light = isDay ? 1 : 0;
    stage = isDay ? 'day' : 'night';
  } else if (event) {
    const progress = (now - event.time + RAMP_SECONDS) / (2 * RAMP_SECONDS);
    light = event.type === 'dawn' ? progress : 1 - progress;
    twilight = Math.sin(Math.PI * progress) * 0.65;
    stage = event.type === 'dawn' ? 'dawn' : now < event.time ? 'sunset' : 'dusk';
  }
  let sunPosition: Sky['sunPosition'] = null;
  if (period) {
    const progress = (now - period.sunrise) / (period.sunset - period.sunrise);
    sunPosition = {
      x: 18 + 64 * progress,
      yPercent: 100 - 85 * Math.sin(Math.PI * progress),
      yPx: Math.max(0, 18 - 180 * Math.min(progress, 1 - progress)),
    };
  } else if (event) {
    sunPosition = { x: event.type === 'dawn' ? 18 : 82, yPercent: 100, yPx: 18 };
  }
  return {
    stage,
    light,
    twilight,
    sun: Boolean(period) || (!betweenDays && isDay && !event),
    sunPosition,
    day,
  };
}

/** The sky for a time of day chosen by hand. */
export function fixedSky(time: Exclude<TimeOfDay, 'live'>): Sky {
  switch (time) {
    case 'day':
      return {
        stage: 'day',
        light: 1,
        twilight: 0,
        sun: true,
        sunPosition: { x: 50, yPercent: 15, yPx: 0 },
        day: true,
      };
    case 'dusk':
      return {
        stage: 'sunset',
        light: 0.45,
        twilight: 0.65,
        sun: true,
        sunPosition: { x: 82, yPercent: 100, yPx: 4 },
        day: false,
      };
    case 'dawn':
      return {
        stage: 'dawn',
        light: 0.45,
        twilight: 0.65,
        sun: true,
        sunPosition: { x: 18, yPercent: 100, yPx: 4 },
        day: false,
      };
    case 'night':
      return { stage: 'night', light: 0, twilight: 0, sun: false, sunPosition: null, day: false };
  }
}

/** Without a location, sunrise and sunset are taken as 06:30 and 18:30 on this device's clock. */
export function clockPeriods(now: Date): SolarPeriod[] {
  return [-1, 0, 1].map((offset) => {
    const at = (hour: number, minute: number) =>
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute).getTime() /
      1000;
    return { sunrise: at(6, 30), sunset: at(18, 30) };
  });
}

export const isClockDay = (now: Date): boolean => {
  const seconds = now.getTime() / 1000;
  return clockPeriods(now).some(({ sunrise, sunset }) => seconds >= sunrise && seconds <= sunset);
};
