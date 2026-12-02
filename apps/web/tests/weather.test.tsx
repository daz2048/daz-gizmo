import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPEARANCE_KEY } from '../src/features/appearance/appearance.ts';
import { AppearanceProvider } from '../src/features/appearance/AppearanceContext.tsx';
import { buildBackupBundle, serializeBundle } from '../src/features/importExport/backup.ts';
import { clearSky } from '../src/features/scenery/applySky.ts';
import Scenery from '../src/features/scenery/Scenery.tsx';
import { SCENES } from '../src/features/scenery/sky.ts';
import { ThemeProvider } from '../src/features/theme/ThemeContext.tsx';
import { parseIpLocation } from '../src/features/weather/ipLocation.ts';
import { parseCities, parseForecast } from '../src/features/weather/openMeteo.ts';
import { parsePlace, type Place } from '../src/features/weather/place.ts';
import { sceneForCode } from '../src/features/weather/weatherCode.ts';
import { WeatherChip } from '../src/features/weather/WeatherChip.tsx';
import { WeatherProvider, useWeather } from '../src/features/weather/WeatherContext.tsx';
import { WeatherSettings } from '../src/features/weather/WeatherSettings.tsx';
import {
  WEATHER_KEY,
  readWeatherStore,
  writeWeatherStore,
} from '../src/features/weather/weatherStore.ts';
import { freshDb } from './helpers.ts';

const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);
const SECONDS = NOW / 1000;

const forecast = (over: Record<string, unknown> = {}, at = SECONDS) => ({
  current: { time: at - 600, weather_code: 61, is_day: 1, temperature_2m: 12.4, ...over },
  daily: { sunrise: [at - 6 * 3600], sunset: [at + 6 * 3600] },
  hourly: { time: [at - 1800, at + 1800], precipitation_probability: [70, 10] },
});
/** A forecast as of right now, for tests that run on the real clock. */
const live = (over: Record<string, unknown> = {}) => forecast(over, Date.now() / 1000);

const WARSAW: Place = {
  name: 'Warsaw, Masovian, Poland',
  latitude: 52.23,
  longitude: 21.01,
  source: 'chosen',
};
const PARIS: Place = { name: 'Paris, France', latitude: 48.86, longitude: 2.35, source: 'chosen' };

/** Live weather is on by default; most tests start from a device where it was switched off. */
const startOff = () =>
  localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ version: 2, liveWeather: false }));

afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  clearSky();
  for (const name of ['theme', 'palette', 'background'])
    delete document.documentElement.dataset[name];
});

describe('weather codes', () => {
  it('maps every code Open-Meteo documents to a scene, and refuses an unknown one', () => {
    const codes = [
      0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85,
      86, 95, 96, 99,
    ];
    for (const code of codes) expect(SCENES).toContain(sceneForCode(code));
    expect([51, 53, 55, 56, 57].map(sceneForCode)).toEqual(Array(5).fill('drizzle'));
    expect([61, 63, 66, 80, 81].map(sceneForCode)).toEqual(Array(5).fill('rain'));
    expect([65, 67, 82].map(sceneForCode)).toEqual(Array(3).fill('heavy-rain'));
    expect(sceneForCode(75)).toBe('snow');
    expect(sceneForCode(95)).toBe('storm');
    expect(() => sceneForCode(42)).toThrow();
    expect(() => sceneForCode(undefined)).toThrow();
  });
});

describe('places', () => {
  it('rounds coordinates to two decimals and rejects anything unusable', () => {
    expect(parsePlace({ ...WARSAW, latitude: 52.23456, longitude: 21.01987 })).toMatchObject({
      latitude: 52.23,
      longitude: 21.02,
    });
    for (const bad of [
      { ...WARSAW, latitude: 91 },
      { ...WARSAW, longitude: Number.NaN },
      { ...WARSAW, name: ' ' },
      { ...WARSAW, source: 'guess' },
      null,
    ]) {
      expect(() => parsePlace(bad)).toThrow();
    }
  });

  it('reads city search and approximate-location answers, and refuses malformed ones', () => {
    expect(
      parseCities({
        results: [
          {
            name: 'Warsaw',
            admin1: 'Masovian',
            country: 'Poland',
            latitude: 52.2297,
            longitude: 21.0122,
          },
        ],
      }),
    ).toEqual([
      { name: 'Warsaw, Masovian, Poland', latitude: 52.23, longitude: 21.01, source: 'chosen' },
    ]);
    expect(parseCities({})).toEqual([]);
    expect(() => parseCities({ results: 'x' })).toThrow();
    expect(
      parseIpLocation({
        success: true,
        city: 'Leeds',
        country: 'United Kingdom',
        latitude: 53.8,
        longitude: -1.55,
      }),
    ).toMatchObject({
      name: 'Leeds, United Kingdom',
      source: 'estimated',
    });
    expect(() => parseIpLocation({ success: false })).toThrow();
    expect(() => parseIpLocation({ success: true, city: '', latitude: 1, longitude: 1 })).toThrow();
  });
});

describe('parseForecast', () => {
  it('reads scene, temperature, rain chance this hour and sun times', () => {
    expect(parseForecast(forecast(), NOW)).toEqual({
      scene: 'rain',
      isDay: true,
      temperature: 12,
      rainChance: 70,
      periods: [{ sunrise: SECONDS - 6 * 3600, sunset: SECONDS + 6 * 3600 }],
      observedAt: SECONDS - 600,
      windy: false,
    });
  });

  it('calls the wind strong from 25 km/h, and calm when the provider did not say', () => {
    expect(parseForecast(forecast({ wind_speed_10m: 24.9 }), NOW).windy).toBe(false);
    expect(parseForecast(forecast({ wind_speed_10m: 25 }), NOW).windy).toBe(true);
    expect(parseForecast(forecast({ wind_speed_10m: 'gale' }), NOW).windy).toBe(false);
  });

  it('copes with missing sun times and rain chance', () => {
    const data = { current: forecast().current };
    expect(parseForecast(data, NOW)).toMatchObject({ rainChance: null, periods: [] });
  });

  it('refuses data that is old, malformed or has an unknown code', () => {
    expect(() => parseForecast(forecast({ time: SECONDS - 3 * 3600 }), NOW)).toThrow();
    expect(() => parseForecast(forecast({ is_day: 2 }), NOW)).toThrow();
    expect(() => parseForecast(forecast({ temperature_2m: 'warm' }), NOW)).toThrow();
    expect(() => parseForecast(forecast({ weather_code: 7 }), NOW)).toThrow();
    expect(() => parseForecast(null, NOW)).toThrow();
  });
});

describe('weather store', () => {
  it('keeps a place with a cache for that place only, and drops corrupt data', () => {
    const weather = parseForecast(forecast(), NOW);
    writeWeatherStore(localStorage, {
      version: 1,
      place: WARSAW,
      cache: { placeKey: '52.23,21.01', weather, fetchedAt: NOW },
    });
    expect(readWeatherStore(localStorage).cache?.weather.scene).toBe('rain');

    localStorage.setItem(
      WEATHER_KEY,
      JSON.stringify({
        version: 1,
        place: WARSAW,
        cache: { placeKey: '1,1', weather, fetchedAt: NOW },
      }),
    );
    expect(readWeatherStore(localStorage).cache).toBeUndefined();

    localStorage.setItem(WEATHER_KEY, '{nope');
    expect(readWeatherStore(localStorage)).toEqual({ version: 1 });
    localStorage.setItem(WEATHER_KEY, JSON.stringify({ place: { name: 'x', latitude: 999 } }));
    expect(readWeatherStore(localStorage).place).toBeUndefined();
  });
});

function Probe() {
  const state = useWeather();
  return (
    <div>
      <output data-testid="status">{state.status}</output>
      <output data-testid="scene">{state.weather?.scene ?? 'none'}</output>
      <output data-testid="place">{state.place?.name ?? 'none'}</output>
      <button onClick={() => state.enableWithPlace(WARSAW)}>warsaw</button>
      <button onClick={() => state.enableWithPlace(PARIS)}>paris</button>
      <button onClick={state.enableWithApproximateLocation}>approximate</button>
      <button onClick={state.disable}>off</button>
      <button onClick={state.forget}>forget</button>
    </div>
  );
}

function app(ui = <Probe />) {
  return (
    <ThemeProvider>
      <AppearanceProvider>
        <WeatherProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </WeatherProvider>
      </AppearanceProvider>
    </ThemeProvider>
  );
}

const answer = (body: unknown, ok = true) =>
  Promise.resolve({ ok, status: ok ? 200 : 500, json: async () => body });
const urls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map((call) => String(call[0]));
const text = (id: string) => screen.getByTestId(id).textContent;

describe('live weather', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    startOff();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('is on by default and asks ipwho.is once for an approximate place on the first visit', async () => {
    localStorage.clear();
    fetchMock.mockImplementation((url: string) =>
      url.startsWith('https://ipwho.is/')
        ? answer({
            success: true,
            city: 'Gosport',
            country: 'United Kingdom',
            latitude: 50.79,
            longitude: -1.13,
          })
        : answer(live()),
    );
    const first = render(
      app(
        <>
          <Probe />
          <WeatherChip />
        </>,
      ),
    );
    await waitFor(() => expect(text('status')).toBe('ready'));
    expect(text('place')).toBe('Gosport, United Kingdom');
    expect(screen.getByTestId('weather-chip').textContent).toContain('12 °C · Rain this hour: 70%');
    first.unmount();

    render(app());
    await waitFor(() => expect(text('status')).toBe('ready'));
    expect(urls(fetchMock).filter((url) => url.includes('ipwho.is'))).toHaveLength(1);
  });

  it('asks again on the next visit after a failed lookup, but only once per visit', async () => {
    localStorage.clear();
    fetchMock.mockImplementation(() => answer({ success: false }));
    const first = render(<StrictMode>{app()}</StrictMode>);
    await waitFor(() => expect(text('status')).toBe('needs-place'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    first.unmount();
    render(app());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it('makes no request while it is off', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    render(app());
    await act(async () => vi.advanceTimersByTime(31 * 60_000));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(text('status')).toBe('off');
  });

  it('asks only the weather host, with rounded coordinates, and shows the scene', async () => {
    fetchMock.mockImplementation(() => answer(live()));
    render(app());
    await act(async () => fireEvent.click(screen.getByText('warsaw')));
    await waitFor(() => expect(text('status')).toBe('ready'));
    expect(text('scene')).toBe('rain');
    const [url] = urls(fetchMock);
    expect(url).toContain('https://api.open-meteo.com/v1/forecast');
    expect(url).toContain('latitude=52.23');
    expect(url).toContain('longitude=21.01');
    const options = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? '{}').liveWeather).toBe(true);
  });

  it('shows nothing from the weather when the request fails, the data is stale or the code is unknown', async () => {
    for (const bad of [
      () => answer({}, false),
      () => answer(live({ time: Date.now() / 1000 - 4 * 3600 })),
      () => answer(live({ weather_code: 7 })),
    ]) {
      localStorage.clear();
      startOff();
      fetchMock.mockReset();
      fetchMock.mockImplementation(bad);
      const view = render(app());
      await act(async () => fireEvent.click(screen.getByText('warsaw')));
      await waitFor(() => expect(text('status')).toBe('unavailable'));
      expect(text('scene')).toBe('none');
      view.unmount();
    }
  });

  it('never shows an earlier place when a late answer arrives after a new place was chosen', async () => {
    let finishWarsaw: (value: unknown) => void = () => undefined;
    fetchMock.mockImplementation((url: string) =>
      url.includes('latitude=52.23')
        ? new Promise((resolve) => (finishWarsaw = resolve))
        : answer(live({ weather_code: 71 })),
    );
    render(app());
    await act(async () => fireEvent.click(screen.getByText('warsaw')));
    await act(async () => fireEvent.click(screen.getByText('paris')));
    await waitFor(() => expect(text('scene')).toBe('snow'));
    await act(async () => finishWarsaw(await answer(live({ weather_code: 0 }))));
    expect(text('scene')).toBe('snow');
    expect(text('place')).toBe('Paris, France');
  });

  it('still loads once when effects run twice, as React does in development', async () => {
    fetchMock.mockImplementation(() => answer(live()));
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ version: 1, liveWeather: true }));
    writeWeatherStore(localStorage, { version: 1, place: WARSAW });
    render(<StrictMode>{app()}</StrictMode>);
    await waitFor(() => expect(text('status')).toBe('ready'));
  });

  it('refreshes every 30 minutes while visible, not on every reload', async () => {
    fetchMock.mockImplementation(() => answer(live()));
    const first = render(app());
    await act(async () => fireEvent.click(screen.getByText('warsaw')));
    await waitFor(() => expect(text('status')).toBe('ready'));
    first.unmount();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    render(app());
    await act(async () => vi.advanceTimersByTime(5 * 60_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockImplementation(() => answer(live({})));
    await act(async () => vi.advanceTimersByTime(26 * 60_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('stops asking when switched off, and forgets the place on request', async () => {
    fetchMock.mockImplementation(() => answer(live()));
    render(app());
    await act(async () => fireEvent.click(screen.getByText('warsaw')));
    await waitFor(() => expect(text('status')).toBe('ready'));
    fireEvent.click(screen.getByText('off'));
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await act(async () => vi.advanceTimersByTime(40 * 60_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(text('status')).toBe('off');
    expect(localStorage.getItem(WEATHER_KEY)).not.toBeNull();
    fireEvent.click(screen.getByText('forget'));
    expect(localStorage.getItem(WEATHER_KEY)).toBeNull();
    expect(text('place')).toBe('none');
  });

  it('asks ipwho.is once for an approximate place, and falls back to asking for a city when that fails', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.startsWith('https://ipwho.is/')
        ? answer({
            success: true,
            city: 'Leeds',
            country: 'United Kingdom',
            latitude: 53.8,
            longitude: -1.55,
          })
        : answer(live({ weather_code: 3 })),
    );
    const first = render(app());
    await act(async () => fireEvent.click(screen.getByText('approximate')));
    await waitFor(() => expect(text('status')).toBe('ready'));
    expect(text('place')).toBe('Leeds, United Kingdom');
    expect(urls(fetchMock).filter((url) => url.includes('ipwho.is'))).toHaveLength(1);
    first.unmount();

    localStorage.clear();
    startOff();
    fetchMock.mockReset();
    fetchMock.mockImplementation(() => answer({ success: false }));
    render(app());
    await act(async () => fireEvent.click(screen.getByText('approximate')));
    await waitFor(() => expect(text('status')).toBe('needs-place'));
    expect(text('place')).toBe('none');
  });

  it('drives the scenery: the weather scene wins over the one picked by hand', async () => {
    fetchMock.mockImplementation(() => answer(live({ weather_code: 61, wind_speed_10m: 31 })));
    localStorage.setItem(
      APPEARANCE_KEY,
      JSON.stringify({
        version: 2,
        liveWeather: false,
        background: 'scenery',
        scene: 'snow',
        time: 'night',
      }),
    );
    render(
      app(
        <>
          <Probe />
          <Scenery studying={false} />
        </>,
      ),
    );
    expect(document.documentElement.dataset['scene']).toBe('snow');
    await act(async () => fireEvent.click(screen.getByText('warsaw')));
    await waitFor(() => expect(document.documentElement.dataset['scene']).toBe('rain'));
    expect(document.documentElement.dataset['skyStage']).toBe('day');
    expect(document.documentElement.dataset['wind']).toBe('');
    fireEvent.click(screen.getByText('off'));
    expect(document.documentElement.dataset['scene']).toBe('snow');
  });
});

describe('weather settings', () => {
  beforeEach(startOff);
  it('shows what is sent before anything is requested, and nothing leaves until a choice is made', async () => {
    const fetchMock = vi.fn(() => answer({ success: false }));
    vi.stubGlobal('fetch', fetchMock);
    render(app(<WeatherSettings />));
    expect(screen.queryByTestId('weather-consent')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on live weather' }));
    expect(screen.getByTestId('weather-consent').textContent).toContain('ipwho.is');
    expect(screen.getByTestId('weather-consent').textContent).toContain('api.open-meteo.com');
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('weather-consent')).toBeNull();
  });

  it('turns on for a typed city and shows the result', async () => {
    const fetchMock = vi.fn((url: string) =>
      url.includes('geocoding')
        ? answer({
            results: [{ name: 'Warsaw', country: 'Poland', latitude: 52.23, longitude: 21.01 }],
          })
        : answer(live({})),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(app(<WeatherSettings />));
    fireEvent.click(screen.getByRole('button', { name: 'Turn on live weather' }));
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Warsaw' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Warsaw, Poland' }));
    await waitFor(() => expect(screen.getByTestId('weather-status').textContent).toContain('Rain'));
    expect(screen.getByTestId('weather-status').textContent).toContain('12 °C in Warsaw, Poland');
    expect(
      fetchMock.mock.calls.map((call) => String(call[0])).some((url) => url.includes('ipwho.is')),
    ).toBe(false);
  });
});

describe('weather chip', () => {
  beforeEach(startOff);
  it('is absent until live weather is on, then shows place, temperature and rain chance, linking to the settings', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => answer(live())),
    );
    render(
      app(
        <>
          <Probe />
          <WeatherChip />
        </>,
      ),
    );
    expect(screen.queryByTestId('weather-chip')).toBeNull();
    await act(async () => fireEvent.click(screen.getByText('warsaw')));
    const chip = await screen.findByTestId('weather-chip');
    await waitFor(() => expect(chip.textContent).toContain('12 °C'));
    expect(chip.textContent).toContain('Warsaw, Masovian, Poland');
    expect(chip.textContent).toContain('Rain this hour: 70%');
    expect(chip.getAttribute('href')).toBe('/settings#weather-heading');
    expect(chip.getAttribute('aria-label')).toContain('Rain');
  });

  it('says so when the weather is unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => answer({}, false)),
    );
    render(
      app(
        <>
          <Probe />
          <WeatherChip />
        </>,
      ),
    );
    await act(async () => fireEvent.click(screen.getByText('warsaw')));
    await waitFor(() =>
      expect(screen.getByTestId('weather-chip').textContent).toContain('Weather unavailable'),
    );
  });
});

describe('backups', () => {
  it('never contain the place or appearance', async () => {
    writeWeatherStore(localStorage, { version: 1, place: WARSAW });
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ version: 1, liveWeather: true }));
    const db = freshDb();
    const json = serializeBundle(await buildBackupBundle(db));
    expect(json).not.toContain('Warsaw');
    expect(json).not.toContain('liveWeather');
  });
});
