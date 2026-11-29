import { createContext, useContext, type ReactNode } from 'react';
import { db as defaultDb, type AppDb } from '../db/dexie.ts';

const DbContext = createContext<AppDb>(defaultDb);

export function DbProvider({ db, children }: { db: AppDb; children: ReactNode }) {
  return <DbContext.Provider value={db}>{children}</DbContext.Provider>;
}

export const useDb = (): AppDb => useContext(DbContext);
