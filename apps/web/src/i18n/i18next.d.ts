import type { en } from './locales/en/index.ts';

// Makes every `t('namespace:key')` call checked against the English source at compile time.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: typeof en;
    returnNull: false;
  }
}
