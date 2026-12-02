import type { ParseKeys } from 'i18next';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAppearance } from '../features/appearance/AppearanceContext.tsx';
import { comingSoonPath, type ComingSoonSlug } from '../features/comingSoon/features.ts';
import { BackupBanner } from '../features/importExport/BackupBanner.tsx';
import { LanguageMenu } from '../features/language/LanguageMenu.tsx';
import { UpdateBanner } from '../features/pwa/UpdateBanner.tsx';
import { ServiceBanner } from '../features/service/ServiceBanner.tsx';
import { QuickSearch } from '../features/search/QuickSearch.tsx';
import { useSearchShortcut } from '../features/search/useSearchShortcut.ts';
import { useHomeStats } from '../features/stats/StatsPanel.tsx';
import { StreakDialog } from '../features/stats/StreakDialog.tsx';
import { ensureStreakSeed } from '../features/stats/streakSeed.ts';
import { CosmeticGuard } from '../features/gems/CosmeticGuard.tsx';
import { useGemsEnabled, useWallet } from '../features/gems/hooks.ts';
import { applyStreakFreezes, ensureGemSeed } from '../features/gems/wallet.ts';
import { useTick } from '../lib/hooks.ts';
import { RainSoundProvider } from '../features/sounds/RainSound.tsx';
import { SoundButton } from '../features/sounds/SoundButton.tsx';
import { ThemeToggle } from '../features/theme/ThemePicker.tsx';
import { useDisplayName } from '../features/profile/name.ts';
import { useDb } from './DbContext.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import {
  BellIcon,
  CloseIcon,
  DecksIcon,
  FlameIcon,
  GemIcon,
  GroupsIcon,
  HistoryIcon,
  HomeIcon,
  MenuIcon,
  PlusIcon,
  ProfileIcon,
  PublicIcon,
  SearchIcon,
  SettingsIcon,
  SocialIcon,
  StudyIcon,
} from './icons.tsx';
import { SidebarDecks } from './SidebarDecks.tsx';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-xl px-3 py-2 text-[0.95rem] font-semibold pointer-coarse:py-3 ${
    isActive
      ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
  }`;

interface NavItem {
  labelKey: ParseKeys<'shell'>;
  to: string;
  icon: (p: { size?: number }) => ReactNode;
  end?: boolean;
}

const soon = (slug: ComingSoonSlug) => comingSoonPath(slug);

const MAIN_NAV: NavItem[] = [
  { labelKey: 'nav.home', to: '/', icon: HomeIcon, end: true },
  { labelKey: 'nav.social', to: soon('social'), icon: SocialIcon },
  { labelKey: 'nav.myDecks', to: '/decks', icon: DecksIcon },
  { labelKey: 'nav.publicDecks', to: '/public-decks', icon: PublicIcon },
  { labelKey: 'nav.studyGroups', to: soon('study-groups'), icon: GroupsIcon },
  { labelKey: 'nav.profile', to: '/profile', icon: ProfileIcon },
];

function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useTranslation('shell');
  const { name, short, custom } = useDisplayName();
  return (
    <div className="flex h-full flex-col">
      <Link
        to="/"
        onClick={onNavigate}
        className="flex min-w-0 items-center gap-2 px-5 pt-5 pb-3 text-xl font-extrabold tracking-tight"
        title={`${name} Studyfox`}
      >
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-8 shrink-0" />
        {/* A chosen name gets the whole line, with "Studyfox" below it, so even a long one never pushes it away. */}
        {custom ? (
          <span className="flex min-w-0 flex-col leading-tight" data-testid="brand-name">
            <span className="truncate">{short}</span>
            <span className="text-xs font-bold tracking-widest text-slate-500 uppercase dark:text-slate-400">
              Studyfox
            </span>
          </span>
        ) : (
          <span className="min-w-0 truncate" data-testid="brand-name">
            {name} Studyfox
          </span>
        )}
      </Link>
      <nav aria-label={t('nav.label')} className="space-y-1 px-3">
        {MAIN_NAV.map(({ labelKey, to, icon: Icon, end }) => (
          <NavLink key={labelKey} to={to} end={end} className={navClass} onClick={onNavigate}>
            <Icon size={28} />
            {t(labelKey)}
          </NavLink>
        ))}
        <div className="my-2 border-t border-slate-200 dark:border-slate-800" />
        <NavLink to="/search" className={navClass} onClick={onNavigate}>
          <SearchIcon size={24} className="mx-0.5 text-slate-500" />
          {t('nav.search')}
        </NavLink>
        <NavLink to="/settings" className={navClass} onClick={onNavigate}>
          <SettingsIcon size={24} className="mx-0.5 text-slate-500" />
          {t('nav.settings')}
        </NavLink>
      </nav>
      <div className="space-y-2 px-3 py-4">
        <Link
          to="/study"
          onClick={onNavigate}
          className="flex items-center justify-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 pointer-coarse:py-3.5 text-sm font-semibold text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
        >
          <StudyIcon size={22} />
          {t('nav.study')}
        </Link>
        <Link
          to="/decks?add=deck"
          onClick={onNavigate}
          className="flex items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2.5 pointer-coarse:py-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <PlusIcon size={16} />
          {t('nav.add')}
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto border-t border-slate-200 px-3 py-4 dark:border-slate-800">
        <div className="mb-2 flex items-center justify-between px-2">
          <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">
            {t('nav.myDecks')}
          </h2>
          <Link
            to="/decks?add=deck"
            onClick={onNavigate}
            aria-label={t('sidebar.addDeck')}
            className="grid size-7 place-items-center rounded-full text-slate-500 pointer-coarse:size-11 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <PlusIcon size={16} />
          </Link>
        </div>
        <SidebarDecks onNavigate={onNavigate} />
      </div>
    </div>
  );
}

const chip =
  'flex h-9 items-center gap-2 pointer-coarse:h-11 rounded-full border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';
const roundButton =
  'grid size-9 place-items-center pointer-coarse:size-11 rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

function TopBar({
  menuOpen,
  onMenu,
  studying,
}: {
  menuOpen: boolean;
  onMenu: () => void;
  studying: boolean;
}) {
  const { t } = useTranslation('shell');
  const stats = useHomeStats();
  const db = useDb();
  const [streakOpen, setStreakOpen] = useState(false);
  const gemsOn = useGemsEnabled() === true;
  const wallet = useWallet();
  const { initial } = useDisplayName();
  const hour = useTick(3_600_000);
  useEffect(() => {
    void (async () => {
      await ensureStreakSeed(db, Date.now());
      await ensureGemSeed(db, Date.now());
      await applyStreakFreezes(db, Date.now());
    })();
  }, [db, hour]);
  // Below md a study session keeps only the menu and the streak, so the card gets the screen.
  const extra = studying ? 'max-md:hidden' : '';
  return (
    <>
      <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-slate-200 bg-white/90 px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <button
          type="button"
          onClick={onMenu}
          aria-label={menuOpen ? t('topBar.closeMenu') : t('topBar.openMenu')}
          aria-expanded={menuOpen}
          aria-controls="sidebar"
          className={`${roundButton} md:hidden`}
        >
          {menuOpen ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
        </button>
        <QuickSearch buttonClass={roundButton} />
        <span className="flex-1" />
        <Link
          to="/history"
          aria-label={t('topBar.studyHistory')}
          className={`${roundButton} ${extra}`}
        >
          <HistoryIcon size={18} />
        </Link>
        {gemsOn && (
          <Link
            to="/gems"
            className={`${chip} hidden sm:flex`}
            aria-label={t('topBar.gems', { count: wallet?.balance ?? 0 })}
            data-testid="gem-chip"
          >
            <GemIcon size={20} />
            {(wallet?.balance ?? 0).toLocaleString()}
          </Link>
        )}
        <CosmeticGuard />
        <Link to={soon('classmates')} className={`${chip} hidden lg:flex`}>
          <span aria-hidden="true" className="size-2 rounded-full bg-emerald-500" />
          {t('topBar.classmates', { count: 0 })}
        </Link>
        <button
          type="button"
          className={chip}
          aria-label={t('topBar.streak', { count: stats?.streak ?? 0 })}
          title={t('topBar.streakTitle')}
          data-testid="streak-chip"
          disabled={!stats}
          onClick={() => setStreakOpen(true)}
        >
          <FlameIcon size={20} />
          {stats?.streak ?? 0}
        </button>
        <Link
          to={soon('notifications')}
          aria-label={t('topBar.notifications')}
          className={`${roundButton} ${extra}`}
        >
          <BellIcon size={18} />
        </Link>
        <div className={extra}>
          <LanguageMenu />
        </div>
        <SoundButton />
        <ThemeToggle className={extra} />
        <Link
          to="/settings"
          aria-label={t('nav.settings')}
          className={`${extra} grid size-9 pointer-coarse:size-11 place-items-center rounded-full bg-gradient-to-br from-orange-300 to-rose-400 text-sm font-bold text-white`}
          data-testid="avatar"
        >
          <span aria-hidden="true">{initial}</span>
        </Link>
      </div>
      {streakOpen && stats && <StreakDialog stats={stats} onClose={() => setStreakOpen(false)} />}
    </>
  );
}

// The sky and its stylesheet are a separate chunk, fetched only once "Scenery" is chosen.
const Scenery = lazy(() => import('../features/scenery/Scenery.tsx'));

/** Puts the chosen name in the tab title in place of "Julia"; every language's title starts with the app's name. */
function useNameInTitle() {
  const { i18n } = useTranslation();
  const { short, custom } = useDisplayName();
  useEffect(() => {
    const title = i18n.t('common:meta.title');
    document.title = custom ? title.replace(/^Julia Studyfox/, `${short} Studyfox`) : title;
  }, [i18n, i18n.language, short, custom]);
}

export function AppShell() {
  const { t } = useTranslation(['shell', 'common']);
  useNameInTitle();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const studying = pathname === '/study' || pathname.startsWith('/study/');
  const { appearance } = useAppearance();
  useSearchShortcut(!studying);
  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <RainSoundProvider>
      <div className="flex min-h-dvh">
        {appearance.background === 'scenery' && (
          <Suspense fallback={null}>
            <Scenery studying={studying} />
          </Suspense>
        )}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-slate-900"
        >
          {t('common:skipToContent')}
        </a>
        {menuOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-900/40 md:hidden"
            aria-hidden="true"
            onClick={() => setMenuOpen(false)}
          />
        )}
        <aside
          id="sidebar"
          className={`scenery-surface fixed inset-y-0 left-0 z-40 w-64 shrink-0 border-r border-slate-200 bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-transform md:sticky md:top-0 md:h-dvh md:translate-x-0 dark:border-slate-800 dark:bg-slate-950 ${
            menuOpen ? 'translate-x-0' : 'invisible -translate-x-full md:visible'
          }`}
        >
          <Sidebar onNavigate={() => setMenuOpen(false)} />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar menuOpen={menuOpen} onMenu={() => setMenuOpen(!menuOpen)} studying={studying} />
          <div className={studying ? 'max-md:hidden' : undefined}>
            <UpdateBanner />
            <ServiceBanner />
            <BackupBanner />
          </div>
          <main
            id="main"
            className="scenery-surface mx-auto w-full max-w-5xl flex-1 px-4 py-6 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] md:px-8"
          >
            <ErrorBoundary key={pathname}>
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </RainSoundProvider>
  );
}
