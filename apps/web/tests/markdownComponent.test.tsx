import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DbProvider } from '../src/components/DbContext.tsx';
import { Markdown } from '../src/components/Markdown.tsx';
import { freshDb, pngMedia, PNG_B64 } from './helpers.ts';
import { base64ToBytes } from '../src/lib/binary.ts';

afterEach(() => vi.restoreAllMocks());

describe('<Markdown>', () => {
  it('resolves stored images to object URLs and revokes them on unmount', async () => {
    const db = freshDb();
    const png = await pngMedia();
    await db.media.put({
      id: png.id,
      mime: 'image/png',
      size: png.size,
      blob: new Blob([base64ToBytes(PNG_B64)], { type: 'image/png' }),
    });
    URL.createObjectURL = vi.fn(() => 'blob:stored-image');
    URL.revokeObjectURL = vi.fn();

    const { container, unmount } = render(
      <DbProvider db={db}>
        <Markdown md={`Look ![chart](media:${png.id}) and ==this==`} />
      </DbProvider>,
    );
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBeNull();
    await waitFor(() => expect(img.getAttribute('src')).toBe('blob:stored-image'));
    expect(container.querySelector('mark.hl')?.textContent).toBe('this');

    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:stored-image');
  });

  it('marks images whose bytes are not stored instead of failing', async () => {
    const db = freshDb();
    const id = 'c'.repeat(64);
    await db.media.put({ id, mime: 'image/png', size: 5 });
    const { container } = render(
      <DbProvider db={db}>
        <Markdown md={`![chart](media:${id})`} />
      </DbProvider>,
    );
    const img = container.querySelector('img') as HTMLImageElement;
    await waitFor(() => expect(img.alt).toMatch(/not loaded/));
    expect(img.getAttribute('src')).toBeNull();
  });

  it('shows an image as not loaded when the database read fails', async () => {
    const db = freshDb();
    db.close();
    const { container } = render(
      <DbProvider db={db}>
        <Markdown md={`![chart](media:${'d'.repeat(64)})`} />
      </DbProvider>,
    );
    const img = container.querySelector('img') as HTMLImageElement;
    await waitFor(() => expect(img.alt).toMatch(/not loaded/));
  });
});
