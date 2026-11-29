import { DeckList } from './features/decks/DeckList.tsx';
import { StatsPanel, useHomeStats } from './features/stats/StatsPanel.tsx';

export function HomePage() {
  const stats = useHomeStats();
  return (
    <>
      <StatsPanel stats={stats} />
      <DeckList retention={stats?.retentionByDeck} />
    </>
  );
}
