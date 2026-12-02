import { useTranslation } from 'react-i18next';
import { Link, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell.tsx';
import { ComingSoonPage } from './features/comingSoon/ComingSoonPage.tsx';
import { DeckPage } from './features/decks/DeckPage.tsx';
import { DecksPage } from './features/decks/DecksPage.tsx';
import { FolderPage } from './features/decks/FolderPage.tsx';
import { HistoryPage } from './features/history/HistoryPage.tsx';
import { SessionDetailPage } from './features/history/SessionDetail.tsx';
import { GemsPage } from './features/gems/GemsPage.tsx';
import { ProfilePage } from './features/profile/ProfilePage.tsx';
import { SearchPage } from './features/search/SearchPage.tsx';
import { SettingsPage } from './features/settings/SettingsPage.tsx';
import { StudyPage } from './features/study/StudyPage.tsx';
import { HomePage } from './HomePage.tsx';
import { PublicDecksPage } from './features/publicDecks/PublicDecksPage.tsx';
import { ReleaseNotesPage } from './features/releases/ReleaseNotesPage.tsx';
import { AboutPage } from './features/seo/AboutPage.tsx';

function NotFound() {
  const { t } = useTranslation('shell');
  return (
    <p>
      {t('notFound.message')}{' '}
      <Link className="underline" to="/">
        {t('notFound.back')}
      </Link>
    </p>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="decks" element={<DecksPage />} />
        <Route path="decks/:deckId" element={<DeckPage />} />
        <Route path="folders/:folderId" element={<FolderPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="profile/:tab" element={<ProfilePage />} />
        <Route path="coming-soon/:feature" element={<ComingSoonPage />} />
        <Route path="gems" element={<GemsPage />} />
        <Route path="study" element={<StudyPage />} />
        <Route path="study/:deckId" element={<StudyPage />} />
        <Route path="study/folder/:folderId" element={<StudyPage />} />
        <Route path="study/cards" element={<StudyPage restudy />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="history/trouble" element={<HistoryPage view="trouble" />} />
        <Route path="history/session/:sessionKey" element={<SessionDetailPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="public-decks" element={<PublicDecksPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="releases" element={<ReleaseNotesPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
