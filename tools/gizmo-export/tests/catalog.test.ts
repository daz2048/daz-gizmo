import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { emptyBundle } from '@julia-studyfox/core';
import { describe, expect, it } from 'vitest';
import { embedMedia, splitBundleByRoot } from '../src/catalog/build.ts';
import { serializeCatalogBundle } from '../src/commands/catalog.ts';
import { tmpDir } from './helpers.ts';

const NOW = Date.UTC(2026, 0, 1);

describe('public catalog bundle splitting', () => {
  it('omits undefined optional properties from generated JSON', () => {
    const bundle = { ...emptyBundle('gizmo', NOW), settings: undefined };
    const text = serializeCatalogBundle(bundle);
    expect(() => JSON.parse(text)).not.toThrow();
    expect(text).not.toContain('settings');
  });

  it('keeps the selected root hierarchy, cards and referenced media only', () => {
    const bundle = emptyBundle('gizmo', NOW);
    bundle.folders.push(
      {
        id: 'root-folder',
        name: 'Root',
        position: 0,
        createdAt: NOW,
        updatedAt: NOW,
        origin: { source: 'gizmo', gizmoId: 'root' },
      },
      {
        id: 'child-folder',
        parentId: 'root-folder',
        name: 'Child',
        position: 0,
        createdAt: NOW,
        updatedAt: NOW,
        origin: { source: 'gizmo', gizmoId: 'child' },
      },
    );
    bundle.decks.push(
      {
        id: 'selected',
        folderId: 'child-folder',
        title: 'Leaf',
        createdAt: NOW,
        updatedAt: NOW,
        origin: { source: 'gizmo', gizmoId: 'leaf' },
      },
      {
        id: 'other',
        title: 'Other',
        createdAt: NOW,
        updatedAt: NOW,
        origin: { source: 'gizmo', gizmoId: 'other' },
      },
    );
    bundle.cards.push(
      {
        id: 'c1',
        deckId: 'selected',
        position: 0,
        type: 'qa',
        content: {
          question: {
            md: 'Q ![x](media:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa)',
          },
        },
        starred: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'c2',
        deckId: 'other',
        position: 0,
        type: 'qa',
        content: { question: { md: 'Other' } },
        starred: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
    );
    bundle.media.push(
      {
        id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        mime: 'image/png',
        size: 1,
      },
      {
        id: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        mime: 'image/png',
        size: 1,
      },
    );

    const selected = splitBundleByRoot(bundle, 'root').bundle;
    expect(selected.folders.map((folder) => folder.id)).toEqual(['root-folder', 'child-folder']);
    expect(selected.decks.map((deck) => deck.id)).toEqual(['selected']);
    expect(selected.cards.map((card) => card.id)).toEqual(['c1']);
    expect(selected.media.map((media) => media.id)).toEqual(['a'.repeat(64)]);
  });

  it('embeds verified bytes while dropping remote source URLs from app bundles', async () => {
    const dir = await tmpDir();
    const bytes = Buffer.from('image');
    const hash = createHash('sha256').update(bytes).digest('hex');
    await writeFile(join(dir, `${hash}.png`), bytes);
    const bundle = emptyBundle('gizmo', NOW);
    bundle.media.push({
      id: hash,
      mime: 'image/png',
      size: bytes.byteLength,
      sourceUrl: 'https://assets.gizmo-apis.com/private/image.png?signature=secret',
    });

    const embedded = await embedMedia(bundle, dir);
    expect(embedded.media[0]).toMatchObject({
      id: hash,
      mime: 'image/png',
      dataBase64: bytes.toString('base64'),
    });
    expect(embedded.media[0]).not.toHaveProperty('sourceUrl');
  });
});
