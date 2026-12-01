import { isTextEntry, useWindowKeydown } from '../../lib/hooks.ts';

const isVisible = (el: HTMLElement) => el.getClientRects().length > 0;

/** A control the keys must leave alone: anything being typed into, picked from or edited in place. */
const isEditing = (target: EventTarget | null) =>
  isTextEntry(target) ||
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLElement && target.isContentEditable);

/**
 * "/" or Ctrl/Cmd+K moves focus to the search box on screen (any element marked `data-search-target`).
 * It only ever moves focus, never the page, so nothing being edited can be lost; and it stays out of the way while
 * typing, while a dialog is open, or when `enabled` is off (a study session uses the keys for answers).
 */
export function useSearchShortcut(enabled: boolean) {
  useWindowKeydown((e) => {
    if (!enabled || e.defaultPrevented || e.altKey || e.isComposing) return;
    const slash = e.key === '/' && !e.ctrlKey && !e.metaKey;
    const palette = e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.shiftKey;
    if (!slash && !palette) return;
    if (isEditing(e.target) || document.querySelector('[role="dialog"]')) return;
    const box = [...document.querySelectorAll<HTMLInputElement>('[data-search-target]')].find(
      isVisible,
    );
    if (!box) return;
    e.preventDefault();
    box.focus();
    box.select();
  });
}
