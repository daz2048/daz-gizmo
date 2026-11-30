import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { fixedEnglish } from '../../i18n/fixedEnglish.ts';
import { i18n } from '../../i18n/index.ts';
import { languageInfo } from '../../i18n/languages.ts';
import type { PendingLanguage } from './LanguageContext.tsx';

export const KEEP_SECONDS = 20;
/** Screen readers hear the countdown only at these moments, not every second. */
const ANNOUNCE_AT = new Set([KEEP_SECONDS, 10, 5]);

/**
 * "Keep this language?" with a countdown, like the display-resolution prompt: the new language is showing but not saved,
 * and it reverts unless kept. Every line is shown in English as well, so someone who cannot read the new language can still
 * find the way back. Closing the tab also reverts, because nothing was saved.
 */
export function KeepLanguageDialog({
  pending,
  onKeep,
  onRevert,
}: {
  pending: PendingLanguage;
  onKeep: () => void;
  onRevert: () => void;
}) {
  const deadline = useRef(Date.now() + KEEP_SECONDS * 1000);
  const [seconds, setSeconds] = useState(KEEP_SECONDS);
  const revert = useRef(onRevert);
  revert.current = onRevert;

  useEffect(() => {
    const id = setInterval(() => {
      const left = Math.ceil((deadline.current - Date.now()) / 1000);
      if (left <= 0) {
        clearInterval(id);
        revert.current();
      } else {
        setSeconds(left);
      }
    }, 250);
    return () => clearInterval(id);
  }, []);

  const to = languageInfo(pending.to);
  const from = languageInfo(pending.from);
  const t = i18n.getFixedT(pending.to, 'language');
  const vars = { count: seconds, previous: from.endonym, language: to.endonym };

  return (
    <Dialog
      title={fixedEnglish.keep.title}
      onClose={onRevert}
      footer={
        <>
          <Button onClick={onRevert} data-autofocus data-testid="language-revert">
            <span className="text-left">
              <span lang={pending.to}>{t('keep.revert', vars)}</span>
              <span lang="en" className="block text-xs font-normal opacity-80">
                {fixedEnglish.keep.revert(from)}
              </span>
            </span>
          </Button>
          <Button variant="primary" onClick={onKeep} data-testid="language-keep">
            <span className="text-left">
              <span lang={pending.to}>{t('keep.keep', vars)}</span>
              <span lang="en" className="block text-xs font-normal opacity-80">
                {fixedEnglish.keep.keep}
              </span>
            </span>
          </Button>
        </>
      }
    >
      <p lang={pending.to} className="text-sm font-semibold">
        {t('keep.title', vars)}
      </p>
      <div aria-hidden="true" className="text-sm text-slate-700 dark:text-slate-300">
        <p lang={pending.to}>{t('keep.body', vars)}</p>
        <p lang="en" className="mt-2">
          {fixedEnglish.keep.body(seconds, from, to)}
        </p>
      </div>
      <p role="status" className="sr-only">
        {ANNOUNCE_AT.has(seconds) ? fixedEnglish.keep.body(seconds, from, to) : ''}
      </p>
    </Dialog>
  );
}
