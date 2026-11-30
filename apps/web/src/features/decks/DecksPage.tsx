import { DeckList } from './DeckList.tsx';
import { useHomeStats } from '../stats/StatsPanel.tsx';

export function DecksPage() {
  const stats = useHomeStats();
  return (
    <>
      <h1 className="sr-only">My decks</h1>
      <DeckList retention={stats?.retentionByDeck} />
    </>
  );
}
