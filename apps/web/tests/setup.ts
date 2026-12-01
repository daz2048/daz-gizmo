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

// Live weather is on by default and would reach real hosts; a test that needs answers stubs fetch itself.
// Loopback stays open for the dev-service tests, which talk to a local server.
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const { hostname } = new URL(href, 'http://localhost');
  if (hostname === 'localhost' || hostname === '127.0.0.1') return realFetch(input, init);
  return Promise.reject(new TypeError(`Network is disabled in unit tests: ${hostname}`));
}) as typeof fetch;

afterEach(() => {
  cleanup();
});
