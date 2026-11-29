import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../src/components/ErrorBoundary.tsx';

function Bomb(): never {
  throw new Error('boom');
}

describe('<ErrorBoundary>', () => {
  it('shows a recoverable message instead of a blank page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toMatch(/Something went wrong.*boom/s);
    vi.restoreAllMocks();
  });
});
