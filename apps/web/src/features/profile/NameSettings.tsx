import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { TextField } from '../../components/Field.tsx';
import { useToast } from '../../components/Toast.tsx';
import {
  cleanName,
  DEFAULT_NAME,
  getProfileName,
  NAME_LIMITS,
  nameLength,
  setProfileName,
  shortName,
} from './name.ts';

/** Settings control: the name the app greets you by. Long names are kept, but only their start fits the sidebar and Home. */
export function NameSettings() {
  const { t } = useTranslation('settings');
  const db = useDb();
  const toast = useToast();
  const saved = useLiveQuery(() => getProfileName(db), [db]);
  const [draft, setDraft] = useState('');
  useEffect(() => setDraft(saved ?? ''), [saved]);

  const length = nameLength(cleanName(draft));
  const typed = nameLength(draft.trim());
  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const name = await setProfileName(db, draft);
      toast(
        name ? t('name.saved', { name }) : t('name.cleared', { name: DEFAULT_NAME }),
        'success',
      );
    } catch {
      toast(t('name.failed'), 'error');
    }
  };
  const clear = async () => {
    setDraft('');
    await setProfileName(db, '');
    toast(t('name.cleared', { name: DEFAULT_NAME }), 'success');
  };

  return (
    <form onSubmit={(e) => void save(e)} className="space-y-2" data-testid="name-settings">
      <TextField
        label={t('name.label')}
        value={draft}
        placeholder={DEFAULT_NAME}
        autoComplete="given-name"
        maxLength={200}
        onChange={(e) => setDraft(e.target.value)}
        hint={t('name.help', { name: DEFAULT_NAME })}
      />
      {length > NAME_LIMITS.shown && (
        <p
          role="status"
          className="text-sm text-amber-800 dark:text-amber-300"
          data-testid="name-warning"
        >
          {t('name.tooLongToShow', {
            count: NAME_LIMITS.shown,
            short: shortName(cleanName(draft)),
          })}
        </p>
      )}
      {typed > NAME_LIMITS.max && (
        <p role="status" className="text-sm text-amber-800 dark:text-amber-300">
          {t('name.tooLongToKeep', { count: NAME_LIMITS.max })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {t('name.save')}
        </Button>
        {saved !== undefined && (
          <Button type="button" onClick={() => void clear()}>
            {t('name.clear')}
          </Button>
        )}
      </div>
    </form>
  );
}
