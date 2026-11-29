import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { db } from './db/dexie.ts';
import { ensurePersistenceRequested } from './db/persist.ts';
import { DbProvider } from './components/DbContext.tsx';
import { ToastProvider } from './components/Toast.tsx';
import { AppRoutes } from './routes.tsx';

export function App() {
  useEffect(() => {
    void ensurePersistenceRequested(db).catch(() => undefined);
  }, []);

  return (
    <DbProvider db={db}>
      <ToastProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </ToastProvider>
    </DbProvider>
  );
}
