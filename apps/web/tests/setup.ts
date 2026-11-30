import 'fake-indexeddb/auto';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import '../src/i18n/index.ts';

// jsdom's Blob/File cannot go through fake-indexeddb's structured clone; Node's can.
Object.assign(globalThis, { Blob: NodeBlob, File: NodeFile });

// jsdom has no object URLs; Markdown uses them for stored images.
URL.createObjectURL = () => 'blob:test-object-url';
URL.revokeObjectURL = () => undefined;

afterEach(() => {
  cleanup();
});
