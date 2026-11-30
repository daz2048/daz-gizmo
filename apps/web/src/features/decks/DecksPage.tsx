import { useTranslation } from 'react-i18next';
import { DeckList } from './DeckList.tsx';
import { useHomeStats } from '../stats/StatsPanel.tsx';

export function DecksPage() {
  const { t } = useTranslation('decks');
  const stats = useHomeStats();
  return (
    <>
      <h1 className="sr-only">{t('page.heading')}</h1>
      <DeckList retention={stats?.retentionByDeck} />
    </>
  );
}
