import { i18n } from '../../i18n/index.ts';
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
      i18n.t('settings:mascots.errors.fileTooLarge', {
        size: formatBytes(file.size),
        limit: formatBytes(uploadBytes),
      }),
    );
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffImage(bytes);
  if (!sniffed) return fail(i18n.t('settings:mascots.errors.notAnImage'));

  if (sniffed.mime === 'image/svg+xml') {
    const clean = env.sanitiseSvg(new TextDecoder().decode(bytes));
    if (!clean) return fail(i18n.t('settings:mascots.errors.svgUnreadable'));
    const blob = new Blob([clean], { type: sniffed.mime });
    if (blob.size > storedBytes) {
      return fail(
        i18n.t('settings:mascots.errors.svgTooLarge', {
          size: formatBytes(blob.size),
          limit: formatBytes(storedBytes),
        }),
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
    return fail(i18n.t('settings:mascots.errors.imageUnreadable'));
  }
  if (Math.min(size.width, size.height) < minSide) {
    return fail(
      i18n.t('settings:mascots.errors.imageTooSmall', {
        width: size.width,
        height: size.height,
        min: minSide,
      }),
    );
  }
  const fits = original.size <= storedBytes && Math.max(size.width, size.height) <= maxSide;
  if (fits) return { ok: true, mascot: { blob: original, ...sniffed, ...size, shrunk: false } };

  if (sniffed.animated) {
    return fail(
      i18n.t('settings:mascots.errors.animatedTooLarge', {
        size: formatBytes(original.size),
        width: size.width,
        height: size.height,
        limit: formatBytes(storedBytes),
        max: maxSide,
      }),
    );
  }
  let shrunk: Blob;
  try {
    shrunk = await env.shrink(original, shrinkTo);
  } catch {
    return fail(i18n.t('settings:mascots.errors.resizeFailed'));
  }
  const mime = shrunk.type === 'image/webp' ? 'image/webp' : 'image/png';
  if (shrunk.size > storedBytes) {
    return fail(
      i18n.t('settings:mascots.errors.stillTooLarge', { limit: formatBytes(storedBytes) }),
    );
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
