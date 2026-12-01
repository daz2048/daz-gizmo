import { fireEvent, screen } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuickSearch } from '../src/features/search/QuickSearch.tsx';
import { useSearchShortcut } from '../src/features/search/useSearchShortcut.ts';
import { renderWithApp } from './render.tsx';

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

function Shell({ enabled }: { enabled: boolean }) {
  useSearchShortcut(enabled);
  return (
    <>
      <QuickSearch buttonClass="round" />
      <input aria-label="Other field" />
      <textarea aria-label="Notes" />
      <Where />
    </>
  );
}

const at = (route: string, enabled = true) => renderWithApp(<Shell enabled={enabled} />, { route });

// jsdom has no layout, so nothing counts as visible unless a test says so.
const showEverything = () =>
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);

beforeEach(() => void showEverything());
afterEach(() => vi.restoreAllMocks());

describe('top-bar search', () => {
  it('opens the search page with what was typed', () => {
    at('/decks');
    const box = screen.getByRole('searchbox', { name: 'Search cards and decks' });
    fireEvent.change(box, { target: { value: 'cell wall' } });
    fireEvent.submit(box.closest('form') as HTMLFormElement);
    expect(screen.getByTestId('where').textContent).toBe('/search?q=cell+wall');
    // The search page has a box of its own, so the top bar's steps aside.
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it.each(['/', '/search', '/study', '/study/deck-1'])('is not shown on %s', (route) => {
    at(route);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Search' })).toBeNull();
  });

  it('is a button to the search page on a phone', () => {
    at('/decks');
    expect(screen.getByRole('link', { name: 'Search' }).getAttribute('href')).toBe('/search');
  });
});

describe('search shortcut', () => {
  it('moves focus to the search box with "/" and Ctrl or Cmd+K, and never leaves the page', () => {
    at('/decks');
    const box = screen.getByRole('searchbox');
    for (const init of [{ key: '/' }, { key: 'k', ctrlKey: true }, { key: 'K', metaKey: true }]) {
      expect(fireEvent.keyDown(document.body, init)).toBe(false);
      expect(document.activeElement).toBe(box);
      (box as HTMLInputElement).blur();
    }
    expect(screen.getByTestId('where').textContent).toBe('/decks');
  });

  it('leaves the keys alone while typing, in a dialog, with other modifiers, or with no box in sight', () => {
    at('/decks');
    const box = screen.getByRole('searchbox');
    const untouched = (target: Element, init: KeyboardEventInit) => {
      expect(fireEvent.keyDown(target, init)).toBe(true);
      expect(document.activeElement).not.toBe(box);
    };
    untouched(screen.getByLabelText('Notes'), { key: '/' });
    untouched(screen.getByLabelText('Other field'), { key: 'k', ctrlKey: true });
    untouched(document.body, { key: '/', altKey: true });
    untouched(document.body, { key: 'k', ctrlKey: true, shiftKey: true });
    untouched(document.body, { key: 'a' });

    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('role', 'dialog');
    untouched(document.body, { key: '/' });
    dialog.remove();

    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([] as unknown as DOMRectList);
    untouched(document.body, { key: '/' });
  });

  it('does nothing when switched off, as in a study session', () => {
    at('/decks', false);
    expect(fireEvent.keyDown(document.body, { key: '/' })).toBe(true);
    expect(document.activeElement).not.toBe(screen.getByRole('searchbox'));
  });
});
