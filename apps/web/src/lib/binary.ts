import { sha256Hex } from '@julia-studyfox/core';

export { sha256Hex };

export async function sha256OfBlob(blob: Blob): Promise<string> {
  return sha256Hex(await readBlob(blob));
}

export type StoredMediaData = Blob | ArrayBuffer;

export function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return Object.prototype.toString.call(value) === '[object ArrayBuffer]';
}

/** Reads current Blob rows and the ArrayBuffer form used for portable IndexedDB writes. */
export async function readBlob(blob: StoredMediaData): Promise<ArrayBuffer> {
  if (isArrayBuffer(blob)) return blob.slice(0);
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

export function toBlob(data: StoredMediaData, type: string): Blob {
  return isArrayBuffer(data) ? new Blob([data], { type }) : data;
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}
