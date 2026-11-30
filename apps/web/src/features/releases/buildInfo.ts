declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;
declare const __APP_COMMIT_DATE__: string;

/** Set by vite.config.ts at build time: the root package.json version and the git commit it was built from. */
export const buildInfo = {
  version: __APP_VERSION__,
  /** Short commit hash, or empty when git was not available. */
  commit: __APP_COMMIT__,
  /** Commit date in milliseconds, or null when unknown. */
  committedAt: __APP_COMMIT_DATE__ ? Date.parse(__APP_COMMIT_DATE__) || null : null,
};
