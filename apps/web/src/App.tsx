import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { db } from './db/dexie.ts';
import { ensurePersistenceRequested } from './db/persist.ts';
import { DbProvider } from './components/DbContext.tsx';
import { ToastProvider } from './components/Toast.tsx';
import { ThemeProvider } from './features/theme/ThemeContext.tsx';
import { AppRoutes } from './routes.tsx';

/** The address the app is served under: "/" normally, "/julia-studyfox/" on GitHub Pages. */
const routerBasename = () => import.meta.env.BASE_URL.replace(/\/+$/, '') || undefined;

export function App() {
  useEffect(() => {
    void ensurePersistenceRequested(db).catch(() => undefined);
  }, []);

  return (
    <ThemeProvider>
      <DbProvider db={db}>
        <ToastProvider>
          <BrowserRouter basename={routerBasename()}>
            <AppRoutes />
          </BrowserRouter>
        </ToastProvider>
      </DbProvider>
    </ThemeProvider>
  );
}
