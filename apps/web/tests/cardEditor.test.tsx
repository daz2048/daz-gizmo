import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CardEditor } from '../src/features/cards/CardEditor.tsx';
import { createCard, createDeck } from '../src/db/index.ts';
import { freshDb, pngMedia, PNG_B64 } from './helpers.ts';
import { renderWithApp } from './render.tsx';
import { base64ToBytes } from '../src/lib/binary.ts';

async function setup() {
  const db = freshDb();
  const deck = await createDeck(db, { title: 'D' });
  const onClose = vi.fn();
  renderWithApp(<CardEditor deckId={deck.id} onClose={onClose} />, { db });
  fireEvent.change(screen.getByLabelText('Card type'), { target: { value: 'fill_blanks' } });
  const textarea = screen.getByLabelText('Text') as HTMLTextAreaElement;
  return { db, deck, onClose, textarea };
}

function type(textarea: HTMLTextAreaElement, value: string, start: number, end: number) {
  fireEvent.change(textarea, { target: { value } });
  textarea.setSelectionRange(start, end);
}

describe('CardEditor highlighting', () => {
  it('wraps the selection in ==..== when the Highlight button is clicked', async () => {
    const { textarea } = await setup();
    type(textarea, 'The mitochondria makes ATP', 4, 16);
    fireEvent.click(screen.getByRole('button', { name: 'Highlight' }));
    await waitFor(() => expect(textarea.value).toBe('The ==mitochondria== makes ATP'));
    expect(textarea.selectionStart).toBe(6);
    expect(textarea.selectionEnd).toBe(18);
    expect(document.querySelector('mark.hl')?.textContent).toBe('mitochondria');
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
  ])('highlights with %s+H', async (_name, mods) => {
    const { textarea } = await setup();
    type(textarea, 'alpha beta', 6, 10);
    const notPrevented = fireEvent.keyDown(textarea, { key: 'h', ...mods });
    expect(notPrevented).toBe(false);
    await waitFor(() => expect(textarea.value).toBe('alpha ==beta=='));
  });

  it('saves the card with its highlights', async () => {
    const { db, deck, textarea, onClose } = await setup();
    type(textarea, 'The nucleus holds DNA', 4, 11);
    fireEvent.click(screen.getByRole('button', { name: 'Highlight' }));
    await waitFor(() => expect(textarea.value).toContain('=='));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const cards = await db.cards.where('deckId').equals(deck.id).toArray();
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      type: 'fill_blanks',
      content: { text: { md: 'The ==nucleus== holds DNA' } },
    });
  });

  it('refuses a fill-in-the-blanks card without any highlight', async () => {
    const { db, textarea, onClose } = await setup();
    type(textarea, 'No highlights here', 0, 0);
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/highlight at least one/i);
    expect(onClose).not.toHaveBeenCalled();
    expect(await db.cards.count()).toBe(0);
  });
});

describe('CardEditor images and read-only cards', () => {
  it('stores a pasted image as media keyed by sha-256 and inserts a media: reference', async () => {
    const { db, textarea } = await setup();
    type(textarea, 'Look: ', 6, 6);
    const file = new File([base64ToBytes(PNG_B64)], 'shot.png', { type: 'image/png' });
    fireEvent.paste(textarea, { clipboardData: { files: [file] } });

    const { id } = await pngMedia();
    await waitFor(() => expect(textarea.value).toBe(`Look: ![](media:${id})`));
    expect((await db.media.get(id))?.blob?.size).toBe(file.size);
  });

  it('shows the other card types read-only with an “editor coming later” note', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'D' });
    const card = await createCard(db, deck.id, {
      type: 'true_false',
      content: { statement: { md: 'The sky is **blue**' }, answer: true },
    });
    renderWithApp(<CardEditor deckId={deck.id} card={card} onClose={() => undefined} />, { db });
    expect(screen.getByRole('note').textContent).toMatch(/editor for them is coming later/i);
    expect(screen.getByText('blue')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
