import { Link, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell.tsx';
import { DeckPage } from './features/decks/DeckPage.tsx';
import { SearchPage } from './features/search/SearchPage.tsx';
import { SettingsPage } from './features/settings/SettingsPage.tsx';
import { StudyPage } from './features/study/StudyPage.tsx';
import { HomePage } from './HomePage.tsx';
import { PublicDecksPage } from './features/publicDecks/PublicDecksPage.tsx';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="decks/:deckId" element={<DeckPage />} />
        <Route path="study" element={<StudyPage />} />
        <Route path="study/:deckId" element={<StudyPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="public-decks" element={<PublicDecksPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route
          path="*"
          element={
            <p>
              Page not found.{' '}
              <Link className="underline" to="/">
                Back to decks
              </Link>
            </p>
          }
        />
      </Route>
    </Routes>
  );
}
