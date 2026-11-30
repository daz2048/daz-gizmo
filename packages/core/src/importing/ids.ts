import { hashString } from '../content/hash.ts';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * Deterministic ULID-shaped id (26 Crockford base32 chars) from a key, so importing the same file
 * again produces the same ids and the app's merge import skips or updates instead of duplicating.
 * Not a security hash: two 53-bit hashes give about 106 bits, plenty to avoid collisions in a collection.
 */
export function importId(kind: 'folder' | 'deck' | 'card', key: string): string {
  const input = `daz-gizmo/import/${kind}/${key}`;
  let n = (BigInt(hashString(input, 1)) << 53n) | BigInt(hashString(input, 2));
  let out = '';
  for (let i = 0; i < 26; i++) {
    out = CROCKFORD.charAt(Number(n & 31n)) + out;
    n >>= 5n;
  }
  return out;
}
