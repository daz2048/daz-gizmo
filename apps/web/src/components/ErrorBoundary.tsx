import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

/** Keeps a rendering bug on one page from blanking the app; stored data is never touched here. */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Render error', error, info.componentStack);
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div
        role="alert"
        className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
      >
        <h1 className="mb-1 text-lg font-semibold">Something went wrong on this page</h1>
        <p className="mb-2 text-sm">
          Your data is stored separately and has not been changed. Try another page or reload.
        </p>
        <pre className="overflow-x-auto text-xs">{error.message}</pre>
      </div>
    );
  }
}
