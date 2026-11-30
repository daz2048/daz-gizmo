import { formatBytes } from '../../lib/format.ts';
import { sniffImage, svgSize, type MascotMime } from './imageFormat.ts';
import { sanitiseSvg } from './sanitiseSvg.ts';

export const MASCOT_LIMITS = {
  /** Largest file accepted at all; still images above the stored limit are shrunk. */
  uploadBytes: 5 * 1024 * 1024,
  storedBytes: 1024 * 1024,
  maxSide: 1024,
  minSide: 64,
  /** Long side of a still image after shrinking. */
  shrinkTo: 512,
  maxUploads: 12,
} as const;

export interface PreparedMascot {
  blob: Blob;
  mime: MascotMime;
  width: number;
  height: number;
  animated: boolean;
  /** True when a still image was shrunk to fit. */
  shrunk: boolean;
}

export type PrepareResult = { ok: true; mascot: PreparedMascot } | { ok: false; error: string };

/** The browser work, separate so the rules can be tested without a real image decoder. */
export interface ImageEnv {
  /** Decodes the image and returns its size; throws if the browser cannot read it. */
  measure(blob: Blob): Promise<{ width: number; height: number }>;
  /** Redraws a still image so its long side is at most `maxSide`; WebP if supported, else PNG. */
  shrink(blob: Blob, maxSide: number): Promise<Blob>;
  sanitiseSvg(text: string): string | null;
}

const fail = (error: string): PrepareResult => ({ ok: false, error });

export async function prepareMascotUpload(
  file: Blob,
  env: ImageEnv = browserImageEnv,
): Promise<PrepareResult> {
  const { uploadBytes, storedBytes, maxSide, minSide, shrinkTo } = MASCOT_LIMITS;
  if (file.size > uploadBytes) {
    return fail(
      `This file is ${formatBytes(file.size)}; the largest file you can upload is ${formatBytes(uploadBytes)}.`,
    );
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffImage(bytes);
  if (!sniffed) return fail('This is not a PNG, GIF, WebP, JPEG or SVG image.');

  if (sniffed.mime === 'image/svg+xml') {
    const clean = env.sanitiseSvg(new TextDecoder().decode(bytes));
    if (!clean) return fail('This SVG could not be read.');
    const blob = new Blob([clean], { type: sniffed.mime });
    if (blob.size > storedBytes) {
      return fail(
        `This SVG is ${formatBytes(blob.size)}; the limit is ${formatBytes(storedBytes)}.`,
      );
    }
    const root = new DOMParser().parseFromString(clean, sniffed.mime).documentElement;
    return {
      ok: true,
      mascot: {
        blob,
        mime: sniffed.mime,
        ...svgSize(root),
        animated: sniffed.animated,
        shrunk: false,
      },
    };
  }

  const original = new Blob([bytes], { type: sniffed.mime });
  let size: { width: number; height: number };
  try {
    size = await env.measure(original);
  } catch {
    return fail('This image could not be read. It may be damaged.');
  }
  if (Math.min(size.width, size.height) < minSide) {
    return fail(
      `This image is ${size.width}×${size.height}; it needs to be at least ${minSide}×${minSide}.`,
    );
  }
  const fits = original.size <= storedBytes && Math.max(size.width, size.height) <= maxSide;
  if (fits) return { ok: true, mascot: { blob: original, ...sniffed, ...size, shrunk: false } };

  if (sniffed.animated) {
    return fail(
      `This animated image is ${formatBytes(original.size)} and ${size.width}×${size.height}; ` +
        `the limit is ${formatBytes(storedBytes)} and ${maxSide}×${maxSide}. Try a smaller GIF or WebP.`,
    );
  }
  let shrunk: Blob;
  try {
    shrunk = await env.shrink(original, shrinkTo);
  } catch {
    return fail('This image could not be resized.');
  }
  const mime = shrunk.type === 'image/webp' ? 'image/webp' : 'image/png';
  if (shrunk.size > storedBytes) {
    return fail(`Even after resizing, this image is over ${formatBytes(storedBytes)}.`);
  }
  const scale = shrinkTo / Math.max(size.width, size.height);
  return {
    ok: true,
    mascot: {
      blob: shrunk,
      mime,
      width: Math.max(1, Math.round(size.width * Math.min(1, scale))),
      height: Math.max(1, Math.round(size.height * Math.min(1, scale))),
      animated: false,
      shrunk: true,
    },
  };
}

export const browserImageEnv: ImageEnv = {
  async measure(blob) {
    const bitmap = await createImageBitmap(blob);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  },
  async shrink(blob, maxSide) {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d canvas');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const encode = (type: string) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
    const webp = await encode('image/webp');
    if (webp?.type === 'image/webp') return webp;
    const png = await encode('image/png');
    if (!png) throw new Error('canvas could not encode');
    return png;
  },
  sanitiseSvg,
};
