export const BACKUP_ERROR_CODES = [
  'size',
  'invalid',
  'incompatible',
  'checksum',
  'crypto',
] as const;
export type BackupErrorCode = (typeof BACKUP_ERROR_CODES)[number];

/**
 * A backup or restore problem the interface can name: each `code` maps to its own plain sentence.
 * `message` is detail for the sentence and for logs; it never carries card text.
 */
export class BackupError extends Error {
  override readonly name = 'BackupError';
  readonly code: BackupErrorCode;

  constructor(code: BackupErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.code = code;
  }
}
