import { BackupError } from './errors.ts';

// Typed locally: core is built without the DOM library, and both browsers and Node provide these globals.
interface WebCryptoGlobals {
  crypto?: { subtle?: { digest(algorithm: 'SHA-256', data: Uint8Array): Promise<ArrayBuffer> } };
  TextEncoder: new () => { encode(input: string): Uint8Array };
}

/** UTF-8 bytes of a string. */
export const utf8Bytes = (text: string): Uint8Array =>
  new (globalThis as unknown as WebCryptoGlobals).TextEncoder().encode(text);

/**
 * Hex sha-256 through Web Crypto (`crypto.subtle`), available in browsers (secure contexts only)
 * and in Node. Strings are hashed as UTF-8. Throws a `crypto` BackupError when it is unavailable.
 */
export async function sha256Hex(data: string | ArrayBuffer | Uint8Array): Promise<string> {
  const subtle = (globalThis as unknown as WebCryptoGlobals).crypto?.subtle;
  if (!subtle) throw new BackupError('crypto', 'Web Crypto (crypto.subtle) is not available');
  const bytes =
    typeof data === 'string'
      ? utf8Bytes(data)
      : data instanceof Uint8Array
        ? data
        : new Uint8Array(data);
  let digest: ArrayBuffer;
  try {
    digest = await subtle.digest('SHA-256', bytes);
  } catch (e) {
    throw new BackupError('crypto', 'sha-256 digest failed', { cause: e });
  }
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
