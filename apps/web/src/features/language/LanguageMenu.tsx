import { useEffect, useRef, useState } from 'react';
import { GlobeIcon } from '../../components/icons.tsx';
import { fixedEnglish } from '../../i18n/fixedEnglish.ts';
import { LANGUAGES } from '../../i18n/languages.ts';
import { useLanguage } from './LanguageContext.tsx';

/**
 * Top-bar language button. Its label is always English and each language is named in its own words, so it can be found
 * and used from any language, including one you cannot read.
 */
export function LanguageMenu() {
  const { language, choose } = useLanguage();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const onPointer = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = [
          ...(root.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []),
        ];
        const at = items.indexOf(document.activeElement as HTMLElement);
        const step = e.key === 'ArrowDown' ? 1 : -1;
        items[(at + step + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        lang="en"
        aria-label={fixedEnglish.menuLabel}
        title={fixedEnglish.menuLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="language-menu"
        onClick={() => setOpen(!open)}
        className="flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 uppercase hover:bg-slate-100 pointer-coarse:h-11 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <GlobeIcon size={18} />
        {language}
      </button>
      {open && (
        <ul
          role="menu"
          lang="en"
          aria-label={fixedEnglish.menuLabel}
          className="absolute right-0 z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          {LANGUAGES.map((l) => (
            <li key={l.code} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={l.code === language}
                data-testid={`language-option-${l.code}`}
                onClick={() => {
                  setOpen(false);
                  void choose(l.code);
                }}
                className={`flex w-full items-baseline justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800 ${
                  l.code === language ? 'font-bold' : 'font-medium'
                }`}
              >
                <span lang={l.code}>{l.endonym}</span>
                {l.code !== 'en' && (
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                    {l.englishName}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
