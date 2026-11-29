import { createHash } from 'node:crypto';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export type IdKind = 'folder' | 'deck' | 'card';

/**
 * Deterministic ULID-shaped id (26 Crockford base32 chars) derived from the Gizmo id, so
 * re-running normalize yields identical ids and the app can upsert instead of duplicating.
 */
export function deterministicId(kind: IdKind, gizmoId: string): string {
  const digest = createHash('sha256').update(`daz-gizmo/${kind}/${gizmoId}`).digest();
  let n = BigInt(`0x${digest.subarray(0, 16).toString('hex')}`);
  let out = '';
  for (let i = 0; i < 26; i++) {
    out = CROCKFORD.charAt(Number(n & 31n)) + out;
    n >>= 5n;
  }
  return out;
}
