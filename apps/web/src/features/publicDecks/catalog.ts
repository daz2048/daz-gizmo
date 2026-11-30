import { GENERATED_PUBLIC_DECKS } from './catalog.generated.ts';

export interface PublicDeckEntry {
  gizmoId: string;
  title: string;
  cardCount: number;
  snapshotId: string;
  scrapedAt: number;
  mediaCount?: number;
  load: () => Promise<unknown>;
}

export const PUBLIC_DECKS: PublicDeckEntry[] = GENERATED_PUBLIC_DECKS;
