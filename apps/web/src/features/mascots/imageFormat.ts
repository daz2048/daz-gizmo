/** Image formats a mascot can use: everything an `<img>` shows that the app's CSP allows as a blob. */
export type MascotMime = 'image/png' | 'image/gif' | 'image/webp' | 'image/jpeg' | 'image/svg+xml';

export interface SniffedImage {
  mime: MascotMime;
  animated: boolean;
}

export const EXTENSION_MIME: Record<string, MascotMime> = {
  png: 'image/png',
  apng: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
};

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

const u32be = (b: Uint8Array, i: number) =>
  (b[i] ?? 0) * 2 ** 24 + (b[i + 1] ?? 0) * 2 ** 16 + (b[i + 2] ?? 0) * 2 ** 8 + (b[i + 3] ?? 0);

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** An APNG has an `acTL` chunk before its first `IDAT`. */
function pngIsAnimated(b: Uint8Array): boolean {
  let i = 8;
  while (i + 8 <= b.length) {
    const type = ascii(b, i + 4, 4);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    i += 12 + u32be(b, i);
  }
  return false;
}

/** Counts image descriptors by walking the GIF block structure; more than one frame is an animation. */
function gifIsAnimated(b: Uint8Array): boolean {
  const skipSubBlocks = (at: number) => {
    let i = at;
    while (i < b.length && b[i] !== 0) i += (b[i] ?? 0) + 1;
    return i + 1;
  };
  const flags = b[10] ?? 0;
  let i = 13 + (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let frames = 0;
  while (i < b.length) {
    const block = b[i];
    if (block === 0x2c) {
      frames += 1;
      if (frames > 1) return true;
      const local = b[i + 9] ?? 0;
      i += 10 + (local & 0x80 ? 3 * 2 ** ((local & 7) + 1) : 0);
      i = skipSubBlocks(i + 1); // the byte after the descriptor is the LZW minimum code size
    } else if (block === 0x21) {
      i = skipSubBlocks(i + 2);
    } else {
      return false; // 0x3b trailer, or a damaged file
    }
  }
  return false;
}

/** An animated WebP is an extended (`VP8X`) file with the animation flag set. */
const webpIsAnimated = (b: Uint8Array) => ascii(b, 12, 4) === 'VP8X' && ((b[20] ?? 0) & 0x02) !== 0;

const SVG_START = /^\s*(?:<\?xml[^>]*>\s*)?(?:(?:<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)\s*)*<svg[\s>]/i;
/** SMIL elements or CSS keyframes inside an SVG. */
const SVG_MOTION = /<animate|<set[\s>]|@keyframes/i;

/** Identifies an image by its bytes, never by its name or the browser's guess. */
export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  if (PNG_SIGNATURE.every((v, i) => bytes[i] === v)) {
    return { mime: 'image/png', animated: pngIsAnimated(bytes) };
  }
  if (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a') {
    return { mime: 'image/gif', animated: gifIsAnimated(bytes) };
  }
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return { mime: 'image/webp', animated: webpIsAnimated(bytes) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', animated: false };
  }
  const text = new TextDecoder().decode(bytes.subarray(0, 64 * 1024)).replace(/^\uFEFF/, '');
  if (SVG_START.test(text)) return { mime: 'image/svg+xml', animated: SVG_MOTION.test(text) };
  return null;
}

/** The size an SVG asks for, from width/height or else its viewBox. */
export function svgSize(svg: Element): { width: number; height: number } {
  const box = (svg.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const length = (name: string, fallback: number | undefined) => {
    const value = Number.parseFloat(svg.getAttribute(name) ?? '');
    return Number.isFinite(value) && value > 0 && !/%$/.test(svg.getAttribute(name) ?? '')
      ? value
      : fallback;
  };
  const [, , vw, vh] = box.length === 4 && box.every(Number.isFinite) ? box : [];
  const width = length('width', vw && vw > 0 ? vw : undefined) ?? 160;
  const height = length('height', vh && vh > 0 ? vh : undefined) ?? 160;
  return { width: Math.round(width), height: Math.round(height) };
}
