import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { APPEARANCE_KEY } from '../src/features/appearance/appearance.ts';
import { AppearanceProvider } from '../src/features/appearance/AppearanceContext.tsx';
import {
  BackgroundPicker,
  SceneryControls,
} from '../src/features/appearance/AppearancePickers.tsx';
import { applySky, clearSky } from '../src/features/scenery/applySky.ts';
import Scenery from '../src/features/scenery/Scenery.tsx';
import {
  clockPeriods,
  computeSky,
  fixedSky,
  isClockDay,
  type SolarPeriod,
} from '../src/features/scenery/sky.ts';
import { WeatherProvider } from '../src/features/weather/WeatherContext.tsx';
import { ThemeProvider } from '../src/features/theme/ThemeContext.tsx';

const HOUR = 3600;
const SUNRISE = 6 * HOUR;
const SUNSET = 18 * HOUR;
// yesterday, today, tomorrow
const PERIODS: SolarPeriod[] = [-1, 0, 1].map((day) => ({
  sunrise: SUNRISE + day * 24 * HOUR,
  sunset: SUNSET + day * 24 * HOUR,
}));

afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  clearSky();
  for (const name of ['theme', 'palette', 'background'])
    delete document.documentElement.dataset[name];
});

describe('computeSky', () => {
  it('is full day at noon, with the sun at the top of its arc', () => {
    const sky = computeSky(12 * HOUR, PERIODS, true);
    expect(sky).toMatchObject({ stage: 'day', light: 1, twilight: 0, sun: true, day: true });
    expect(sky.sunPosition?.x).toBeCloseTo(50);
    expect(sky.sunPosition?.yPercent).toBeCloseTo(15);
  });

  it('is night in the small hours, without a sun', () => {
    expect(computeSky(2 * HOUR, PERIODS, false)).toMatchObject({
      stage: 'night',
      light: 0,
      sun: false,
      sunPosition: null,
    });
  });

  it('ramps through dawn, sunset and dusk over 45 minutes either side of the event', () => {
    expect(computeSky(SUNRISE - 40 * 60, PERIODS, false).stage).toBe('dawn');
    const atSunrise = computeSky(SUNRISE, PERIODS, true);
    expect(atSunrise.light).toBeCloseTo(0.5);
    expect(atSunrise.twilight).toBeCloseTo(0.65);
    expect(computeSky(SUNSET - 10 * 60, PERIODS, true).stage).toBe('sunset');
    expect(computeSky(SUNSET + 10 * 60, PERIODS, false).stage).toBe('dusk');
    expect(computeSky(SUNSET + 50 * 60, PERIODS, false).stage).toBe('night');
  });

  it('falls back to the day/night flag when there are no sunrise or sunset times', () => {
    expect(computeSky(12 * HOUR, [], true)).toMatchObject({ stage: 'day', light: 1 });
    expect(computeSky(12 * HOUR, [], false)).toMatchObject({ stage: 'night', light: 0 });
  });
});

describe('fixed and clock skies', () => {
  it('maps each picked time of day to a stage', () => {
    expect(fixedSky('day').stage).toBe('day');
    expect(fixedSky('dusk').stage).toBe('sunset');
    expect(fixedSky('dawn').stage).toBe('dawn');
    expect(fixedSky('night')).toMatchObject({ stage: 'night', light: 0, sun: false });
  });

  it('takes sunrise as 06:30 and sunset as 18:30 on the device clock', () => {
    const [yesterday, today, tomorrow] = clockPeriods(new Date(2026, 5, 15, 12, 0));
    expect(new Date(today!.sunrise * 1000).getHours()).toBe(6);
    expect(new Date(today!.sunset * 1000).getMinutes()).toBe(30);
    expect(today!.sunrise - yesterday!.sunrise).toBeGreaterThan(23 * HOUR);
    expect(tomorrow!.sunset).toBeGreaterThan(today!.sunset);
    expect(isClockDay(new Date(2026, 5, 15, 12))).toBe(true);
    expect(isClockDay(new Date(2026, 5, 15, 23))).toBe(false);
  });
});

describe('applySky', () => {
  it('writes the scene to <html> and removes it again', () => {
    applySky({
      scene: 'rain',
      sky: fixedSky('night'),
      fixed: true,
      animated: false,
      paused: true,
    });
    const root = document.documentElement;
    expect(root.dataset['scene']).toBe('rain');
    expect(root.dataset['skyStage']).toBe('night');
    expect(root.dataset['motion']).toBe('off');
    expect(root.dataset['paused']).toBe('');
    expect(root.style.getPropertyValue('--sky-darkness')).toBe('1.000');
    clearSky();
    expect(root.dataset['scene']).toBeUndefined();
    expect(root.style.getPropertyValue('--sky-light')).toBe('');
  });
});

function setup(settings: Record<string, unknown>, ui = <Scenery studying={false} />) {
  localStorage.setItem(
    APPEARANCE_KEY,
    JSON.stringify({ version: 2, liveWeather: false, ...settings }),
  );
  return render(
    <ThemeProvider>
      <AppearanceProvider>
        <WeatherProvider>{ui}</WeatherProvider>
      </AppearanceProvider>
    </ThemeProvider>,
  );
}

describe('<Scenery />', () => {
  it('sets the chosen scene and time on <html>, hides itself from assistive technology and cleans up', () => {
    const { unmount } = setup({ background: 'scenery', scene: 'rain', time: 'night' });
    const root = document.documentElement;
    expect(root.dataset['scene']).toBe('rain');
    expect(root.dataset['skyStage']).toBe('night');
    expect(root.dataset['motion']).toBe('on');
    expect(screen.getByTestId('scenery').getAttribute('aria-hidden')).toBe('true');
    unmount();
    expect(root.dataset['scene']).toBeUndefined();
  });

  it('starts still when the device asks for reduced motion, unless animations were chosen', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    const first = setup({ background: 'scenery' });
    expect(document.documentElement.dataset['motion']).toBe('off');
    first.unmount();
    setup({ background: 'scenery', animations: true });
    expect(document.documentElement.dataset['motion']).toBe('on');
  });

  it('blows a hand-picked scene about when "Windy" is on, and cleans up', () => {
    const { unmount } = setup({ background: 'scenery', scene: 'heavy-rain', windy: true });
    const root = document.documentElement;
    expect(root.dataset['scene']).toBe('heavy-rain');
    expect(root.dataset['wind']).toBe('');
    unmount();
    expect(root.dataset['wind']).toBeUndefined();
    setup({ background: 'scenery', scene: 'drizzle' });
    expect(root.dataset['scene']).toBe('drizzle');
    expect(root.dataset['wind']).toBeUndefined();
  });

  it('holds still on study pages only while "calm while studying" is on', () => {
    const calm = setup({ background: 'scenery' }, <Scenery studying />);
    expect(document.documentElement.dataset['paused']).toBe('');
    calm.unmount();
    setup({ background: 'scenery', calmWhileStudying: false }, <Scenery studying />);
    expect(document.documentElement.dataset['paused']).toBeUndefined();
  });

  it('follows the clock once a minute when the time is "live"', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0));
    setup({ background: 'scenery', time: 'live' });
    expect(document.documentElement.dataset['skyStage']).toBe('day');
    act(() => {
      vi.setSystemTime(new Date(2026, 5, 15, 23, 0));
      vi.advanceTimersByTime(60_000);
    });
    expect(document.documentElement.dataset['skyStage']).toBe('night');
  });
});

describe('scenery controls', () => {
  it('appear only with the Scenery background and change the scene', () => {
    setup(
      { background: 'plain' },
      <>
        <BackgroundPicker />
        <SceneryControls />
      </>,
    );
    expect(screen.queryByTestId('scenery-controls')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Scenery' }));
    expect(screen.getByTestId('scenery-controls')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Rain (with a frog)' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Night' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Animate the scenery' }));
    expect(JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? '{}')).toMatchObject({
      background: 'scenery',
      scene: 'rain',
      time: 'night',
      animations: false,
    });
  });
});
