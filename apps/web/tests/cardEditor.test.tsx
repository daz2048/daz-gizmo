import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CardEditor } from '../src/features/cards/CardEditor.tsx';
import { createCard, createDeck } from '../src/db/index.ts';
import { freshDb, pngMedia, PNG_B64, reviewLog, schedule } from './helpers.ts';
import { renderWithApp } from './render.tsx';
import { base64ToBytes, readBlob } from '../src/lib/binary.ts';
import type { CardDraft } from '../src/db/repositories/cards.ts';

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
    const stored = (await db.media.get(id))?.blob;
    expect(stored && (await readBlob(stored)).byteLength).toBe(file.size);
  });

  it('shows image questions read-only with an “editor coming later” note', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'D' });
    const image = await pngMedia();
    const card = await createCard(db, deck.id, {
      type: 'image_question',
      content: { mediaId: image.id, caption: { md: 'The sky is **blue**' }, labels: [] },
    });
    renderWithApp(<CardEditor deckId={deck.id} card={card} onClose={() => undefined} />, { db });
    expect(screen.getByRole('note').textContent).toMatch(/editor for them is coming later/i);
    expect(screen.getByText('blue')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function newEditor(type: string) {
  const db = freshDb();
  const deck = await createDeck(db, { title: 'D' });
  const onClose = vi.fn();
  renderWithApp(<CardEditor deckId={deck.id} onClose={onClose} />, { db });
  change('Card type', type);
  return { db, deck, onClose };
}

describe('native card editors', () => {
  it('requires an explicit true/false answer and saves false', async () => {
    const { db, onClose } = await newEditor('true_false');
    change('Statement', 'Sky is green');
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect(screen.getByRole('alert').textContent).toMatch(/choose true or false/i);
    change('Correct answer', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((await db.cards.toArray())[0]).toMatchObject({
      type: 'true_false',
      content: { statement: { md: 'Sky is green' }, answer: false },
    });
  });

  it('validates options and saves their text and correct flags', async () => {
    const { db, onClose } = await newEditor('multi_select');
    change('Question', 'Pick colours');
    change('Option 1', '**Blue**');
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect(screen.getByRole('alert').textContent).toMatch(/two non-empty options/i);
    change('Option 2', 'Table');
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect(screen.getByRole('alert').textContent).toMatch(/mark at least one/i);
    fireEvent.click(screen.getByLabelText('Option 1 is correct'));
    fireEvent.click(screen.getByRole('button', { name: 'Add option' }));
    change('Option 3', '$red$');
    fireEvent.click(screen.getByLabelText('Option 3 is correct'));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((await db.cards.toArray())[0]).toMatchObject({
      type: 'multi_select',
      content: {
        question: { md: 'Pick colours' },
        options: [
          { text: { md: '**Blue**' }, correct: true },
          { text: { md: 'Table' }, correct: false },
          { text: { md: '$red$' }, correct: true },
        ],
      },
    });
  });

  it('validates order items, reorders them and keeps the image on its row', async () => {
    const { db, onClose } = await newEditor('order_items');
    change('Prompt', 'Order');
    change('Item 1', 'A');
    change('Item 2', 'A');
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect(screen.getByRole('alert').textContent).toMatch(/distinct items/i);
    change('Item 2', 'B');
    const item = screen.getByLabelText('Item 2') as HTMLTextAreaElement;
    item.setSelectionRange(1, 1);
    const file = new File([base64ToBytes(PNG_B64)], 'shot.png', { type: 'image/png' });
    fireEvent.paste(item, { clipboardData: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Move item 2 up' }));
    const { id } = await pngMedia();
    await waitFor(() =>
      expect((screen.getByLabelText('Item 1') as HTMLTextAreaElement).value).toBe(
        `B![](media:${id})`,
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((await db.cards.toArray())[0]).toMatchObject({
      type: 'order_items',
      content: { prompt: { md: 'Order' }, items: [{ md: `B![](media:${id})` }, { md: 'A' }] },
    });
  });

  it('validates complete and distinct pairs and enforces the eight-pair limit', async () => {
    const { db, onClose } = await newEditor('match_pairs');
    change('Pair 1 left', 'A');
    change('Pair 1 right', 'X');
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect(screen.getByRole('alert').textContent).toMatch(/two complete pairs/i);
    change('Pair 2 left', 'B');
    change('Pair 2 right', 'X');
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    expect(screen.getByRole('alert').textContent).toMatch(/distinct right-hand/i);
    change('Pair 2 right', 'Y');
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole('button', { name: 'Add pair' }));
    expect((screen.getByRole('button', { name: 'Add pair' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    for (let i = 8; i >= 3; i--) {
      fireEvent.click(screen.getByRole('button', { name: `Remove pair ${i}` }));
    }
    expect(document.activeElement).toBe(screen.getByLabelText('Pair 2 left'));
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((await db.cards.toArray())[0]).toMatchObject({
      type: 'match_pairs',
      content: {
        pairs: [
          { left: { md: 'A' }, right: { md: 'X' } },
          { left: { md: 'B' }, right: { md: 'Y' } },
        ],
      },
    });
  });

  it('keeps new-card drafts separate and resets them after save and add another', async () => {
    const { db } = await newEditor('multi_select');
    change('Question', 'First');
    change('Option 1', 'A');
    change('Option 2', 'B');
    fireEvent.click(screen.getByLabelText('Option 1 is correct'));
    change('Card type', 'true_false');
    change('Statement', 'Other draft');
    change('Card type', 'multi_select');
    expect((screen.getByLabelText('Question') as HTMLTextAreaElement).value).toBe('First');
    fireEvent.click(screen.getByRole('button', { name: 'Save & add another' }));
    await waitFor(() =>
      expect((screen.getByLabelText('Question') as HTMLTextAreaElement).value).toBe(''),
    );
    expect(await db.cards.count()).toBe(1);
    expect((screen.getByLabelText('Card type') as HTMLSelectElement).value).toBe('multi_select');
    expect((screen.getByLabelText('Option 1 is correct') as HTMLInputElement).checked).toBe(false);
    change('Card type', 'true_false');
    expect((screen.getByLabelText('Statement') as HTMLTextAreaElement).value).toBe('');
  });

  const drafts: CardDraft[] = [
    { type: 'true_false', content: { statement: { md: 'Statement' }, answer: false } },
    {
      type: 'multi_select',
      content: {
        question: { md: 'Question' },
        options: [
          { text: { md: 'A' }, correct: true },
          { text: { md: 'B' }, correct: false },
        ],
      },
    },
    {
      type: 'order_items',
      content: { prompt: { md: 'Prompt' }, items: [{ md: 'A' }, { md: 'B' }] },
    },
    {
      type: 'match_pairs',
      content: {
        pairs: [
          { left: { md: 'A' }, right: { md: 'X' } },
          { left: { md: 'B' }, right: { md: 'Y' } },
        ],
      },
    },
  ];

  it.each(drafts)('edits $type without changing identity, schedule or history', async (draft) => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'D' });
    const card = await createCard(db, deck.id, draft);
    await db.cards.update(card.id, {
      starred: true,
      origin: { source: 'gizmo', gizmoId: 'original' },
    });
    const before = await db.cards.get(card.id);
    const originalSchedule = schedule(card.id);
    const originalLog = reviewLog('review', card.id, deck.id);
    await db.schedule.put(originalSchedule);
    await db.reviewLogs.put(originalLog);
    const onClose = vi.fn();
    renderWithApp(<CardEditor deckId={deck.id} card={before} onClose={onClose} />, { db });
    expect(screen.queryByLabelText('Card type')).toBeNull();
    if (draft.type === 'true_false') change('Statement', 'Edited');
    if (draft.type === 'multi_select') change('Option 1', 'Edited');
    if (draft.type === 'order_items') change('Item 1', 'Edited');
    if (draft.type === 'match_pairs') change('Pair 1 left', 'Edited');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const after = await db.cards.get(card.id);
    expect(after).toMatchObject({
      id: before?.id,
      deckId: before?.deckId,
      type: before?.type,
      position: before?.position,
      starred: true,
      origin: before?.origin,
      createdAt: before?.createdAt,
    });
    expect(after?.content).not.toEqual(before?.content);
    if (after?.type === 'true_false') expect(after.content.answer).toBe(false);
    expect(await db.schedule.get(card.id)).toEqual(originalSchedule);
    expect(await db.reviewLogs.get('review')).toEqual(originalLog);
  });

  it('allows imported oversized match cards to be repaired without dropping rows', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'D' });
    const card = await createCard(db, deck.id, {
      type: 'match_pairs',
      content: {
        pairs: Array.from({ length: 9 }, (_, i) => ({
          left: { md: `L${i}` },
          right: { md: `R${i}` },
        })),
      },
    });
    const onClose = vi.fn();
    renderWithApp(<CardEditor deckId={deck.id} card={card} onClose={onClose} />, { db });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByRole('alert').textContent).toMatch(/at most 8 pairs/i);
    expect((await db.cards.get(card.id))?.content).toEqual(card.content);
    fireEvent.click(screen.getByRole('button', { name: 'Remove pair 9' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const saved = await db.cards.get(card.id);
    expect(saved?.type === 'match_pairs' && saved.content.pairs).toHaveLength(8);
  });
});
