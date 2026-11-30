import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { BackupBanner } from '../features/importExport/BackupBanner.tsx';
import { ServiceBanner } from '../features/service/ServiceBanner.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';

const link = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm font-medium ${
    isActive
      ? 'bg-indigo-100 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-100'
      : 'text-slate-700 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'
  }`;

export function AppShell() {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-slate-900"
      >
        Skip to content
      </a>
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <nav aria-label="Main" className="mx-auto flex max-w-5xl items-center gap-1 px-4 py-2">
          <span className="mr-3 text-lg font-bold tracking-tight">daz-gizmo</span>
          <NavLink to="/" end className={link}>
            Decks
          </NavLink>
          <NavLink to="/study" className={link}>
            Study
          </NavLink>
          <NavLink to="/search" className={link}>
            Search
          </NavLink>
          <NavLink to="/public-decks" className={link}>
            Public decks
          </NavLink>
          <span className="flex-1" />
          <NavLink to="/settings" className={link}>
            Settings
          </NavLink>
        </nav>
      </header>
      <ServiceBanner />
      <BackupBanner />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
    </div>
  );
}
