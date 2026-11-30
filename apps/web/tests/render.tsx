import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { DbProvider } from '../src/components/DbContext.tsx';
import { ToastProvider } from '../src/components/Toast.tsx';
import type { AppDb } from '../src/db/dexie.ts';
import { LanguageProvider } from '../src/features/language/LanguageContext.tsx';
import { freshDb } from './helpers.ts';

export function renderWithApp(ui: ReactElement, opts: { db?: AppDb; route?: string } = {}) {
  const db = opts.db ?? freshDb();
  const result = render(
    <DbProvider db={db}>
      <ToastProvider>
        <LanguageProvider>
          <MemoryRouter initialEntries={[opts.route ?? '/']}>{ui}</MemoryRouter>
        </LanguageProvider>
      </ToastProvider>
    </DbProvider>,
  );
  return { db, ...result };
}
