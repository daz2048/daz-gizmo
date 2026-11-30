import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageMenu } from '../src/features/language/LanguageMenu.tsx';
import { LanguagePicker } from '../src/features/language/LanguagePicker.tsx';
import { KEEP_SECONDS } from '../src/features/language/KeepLanguageDialog.tsx';
import { applyLanguage, i18n } from '../src/i18n/index.ts';
import {
  LANGUAGE_KEY,
  languageFromSearch,
  readLanguage,
  withoutLanguageParam,
  writeLanguage,
} from '../src/i18n/language.ts';
import { LANGUAGES } from '../src/i18n/languages.ts';
import { startI18n } from '../src/i18n/start.ts';
import { renderWithApp } from './render.tsx';

afterEach(async () => {
  vi.useRealTimers();
  localStorage.clear();
  await applyLanguage('en');
  window.history.replaceState(null, '', '/');
});

describe('saved language', () => {
  it('is English unless a supported language was saved', () => {
    expect(readLanguage(localStorage)).toBe('en');
    localStorage.setItem(LANGUAGE_KEY, 'klingon');
    expect(readLanguage(localStorage)).toBe('en');
    writeLanguage(localStorage, 'pl');
    expect(readLanguage(localStorage)).toBe('pl');
  });

  it('survives storage that throws', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readLanguage(blocked)).toBe('en');
    expect(() => writeLanguage(blocked, 'fr')).not.toThrow();
  });

  it('reads ?lang= and removes only that parameter', () => {
    expect(languageFromSearch('?lang=de')).toBe('de');
    expect(languageFromSearch('?lang=xx')).toBeUndefined();
    expect(languageFromSearch('')).toBeUndefined();
    expect(withoutLanguageParam('http://localhost/decks?a=1&lang=en#top')).toBe('/decks?a=1#top');
  });
});

describe('?lang= escape hatch', () => {
  it('beats a saved language, is saved at once, and leaves the address clean', async () => {
    writeLanguage(localStorage, 'pl');
    window.history.replaceState(null, '', '/settings?lang=en');
    await startI18n();
    expect(i18n.language).toBe('en');
    expect(readLanguage(localStorage)).toBe('en');
    expect(window.location.pathname + window.location.search).toBe('/settings');
  });

  it('applies a saved language before the first render', async () => {
    writeLanguage(localStorage, 'de');
    await startI18n();
    expect(i18n.language).toBe('de');
    expect(document.documentElement.lang).toBe('de');
    expect(document.title).toMatch(/Lernkarten/);
  });
});

describe('plural forms', () => {
  it.each([
    ['pl', 1, 'sekundę'],
    ['pl', 2, 'sekundy'],
    ['pl', 5, 'sekund'],
    ['pl', 22, 'sekundy'],
    ['uk', 1, 'секунду'],
    ['uk', 3, 'секунди'],
    ['uk', 11, 'секунд'],
    ['de', 1, 'Sekunde '],
    ['de', 20, 'Sekunden'],
  ] as const)('%s with %i', async (lng, count, word) => {
    await applyLanguage(lng);
    const text = i18n.t('language:keep.body', { count, previous: 'A', language: 'B', lng });
    expect(text).toContain(word);
  });
});

describe('switching language', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  });

  const openPolish = async () => {
    renderWithApp(
      <>
        <LanguageMenu />
        <LanguagePicker />
      </>,
    );
    fireEvent.click(screen.getByTestId('language-menu'));
    fireEvent.click(screen.getByTestId('language-option-pl'));
    return screen.findByRole('dialog');
  };

  it('tries the language without saving it, and reverts when time runs out', async () => {
    await openPolish();
    expect(i18n.language).toBe('pl');
    expect(readLanguage(localStorage)).toBe('en');

    act(() => {
      vi.advanceTimersByTime((KEEP_SECONDS - 1) * 1000);
    });
    expect(screen.getByRole('dialog')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(i18n.language).toBe('en'));
    expect(readLanguage(localStorage)).toBe('en');
  });

  it('saves the language when kept', async () => {
    await openPolish();
    fireEvent.click(screen.getByTestId('language-keep'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(readLanguage(localStorage)).toBe('pl');
    expect(i18n.language).toBe('pl');
  });

  it('goes back on the button and on Escape', async () => {
    await openPolish();
    fireEvent.click(screen.getByTestId('language-revert'));
    await waitFor(() => expect(i18n.language).toBe('en'));

    fireEvent.click(screen.getByTestId('language-menu'));
    fireEvent.click(screen.getByTestId('language-option-fr'));
    await screen.findByRole('dialog');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(i18n.language).toBe('en'));
    expect(readLanguage(localStorage)).toBe('en');
  });

  it('returns to the saved language, not to English, when a second trial is declined', async () => {
    writeLanguage(localStorage, 'fr');
    await applyLanguage('fr');
    renderWithApp(<LanguageMenu />);
    fireEvent.click(screen.getByTestId('language-menu'));
    fireEvent.click(screen.getByTestId('language-option-de'));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByTestId('language-revert'));
    await waitFor(() => expect(i18n.language).toBe('fr'));
    expect(readLanguage(localStorage)).toBe('fr');
  });

  it('saves English at once, with no countdown', async () => {
    await applyLanguage('de');
    writeLanguage(localStorage, 'de');
    renderWithApp(<LanguageMenu />);
    fireEvent.click(screen.getByTestId('language-menu'));
    fireEvent.click(screen.getByTestId('language-option-en'));
    await waitFor(() => expect(i18n.language).toBe('en'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(readLanguage(localStorage)).toBe('en');
  });

  it('keeps the globe button and the way back in English in every language', async () => {
    await applyLanguage('uk');
    renderWithApp(
      <>
        <LanguageMenu />
        <LanguagePicker />
      </>,
    );
    const globe = screen.getByTestId('language-menu');
    expect(globe.getAttribute('aria-label')).toBe('Language');
    expect(globe.getAttribute('lang')).toBe('en');
    expect(screen.getByTestId('language-picker').textContent).toContain('?lang=en');
    fireEvent.click(globe);
    for (const l of LANGUAGES) {
      expect(screen.getByTestId(`language-option-${l.code}`).textContent).toContain(l.endonym);
    }
  });
});
