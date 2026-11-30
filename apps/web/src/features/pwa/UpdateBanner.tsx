import { Button } from '../../components/Button.tsx';
import { applyServiceWorkerUpdate, useUpdateReady } from './serviceWorker.ts';

/** Offered when a newer build has been downloaded in the background; your cards are untouched by reloading. */
export function UpdateBanner() {
  if (!useUpdateReady()) return null;
  return (
    <aside
      aria-label="App update"
      data-testid="update-banner"
      role="status"
      className="border-b border-sky-300 bg-sky-100 text-sky-950 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
        <p>
          <strong>A new version is ready.</strong> Reload to use it. Your cards stay as they are.
        </p>
        <Button size="sm" variant="primary" onClick={applyServiceWorkerUpdate}>
          Reload
        </Button>
      </div>
    </aside>
  );
}
