import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDb } from '../../components/DbContext.tsx';
import { Studyfox } from '../../components/Studyfox.tsx';
import { toBlob } from '../../lib/binary.ts';
import { useAppearance } from '../appearance/AppearanceContext.tsx';
import { findBuiltin, mascotAspect } from './builtin.ts';
import { MascotUmbrella, umbrellaReach, useShelter } from './MascotUmbrella.tsx';
import { getMascotChoice, listMascots, resolveChoice, uploadIdOf } from './store.ts';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

export function useReducedMotion(): boolean {
  const query = () =>
    typeof window.matchMedia === 'function' ? window.matchMedia(REDUCED_MOTION) : undefined;
  const [reduced, setReduced] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const q = query();
    if (!q) return;
    const onChange = () => setReduced(q.matches);
    q.addEventListener('change', onChange);
    return () => q.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/** An object URL for a stored image, revoked when it is no longer shown. */
export function useMediaUrl(id: string | undefined): string | undefined | null {
  const db = useDb();
  const blob = useLiveQuery(async () => {
    if (!id) return null;
    const row = await db.media.get(id);
    return row?.blob ? toBlob(row.blob, row.mime) : null;
  }, [db, id]);
  const [url, setUrl] = useState<string | null>();
  useEffect(() => {
    if (!blob) {
      setUrl(blob);
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

/** The current choice, resolved to something that exists; undefined while the database loads. */
export function useMascotChoice(): string | undefined {
  const db = useDb();
  return useLiveQuery(
    async () => resolveChoice(await getMascotChoice(db), await listMascots(db)),
    [db],
  );
}

/**
 * The chosen mascot, drawn decoratively in a fixed box so the layout never jumps. A wide scene is
 * `size` tall and up to 1.5 times as wide; it may narrow on a small screen, but never below a square.
 */
export function Mascot({ size = 150 }: { size?: number }) {
  const choice = useMascotChoice();
  const aspect = choice ? mascotAspect(choice) : 1;
  const shelter = useShelter();
  const { appearance } = useAppearance();
  const reduced = useReducedMotion();
  const umbrella = choice && shelter && appearance.umbrella !== 'none' ? appearance.umbrella : null;
  return (
    <div
      className={`relative isolate ${aspect > 1 ? 'shrink' : 'shrink-0'}`}
      style={{
        width: size * aspect,
        minWidth: size,
        height: size,
        // Room above for the umbrella, so it never covers what is over the mascot.
        marginTop: umbrella && shelter ? umbrellaReach(size, shelter === 'cloud') : undefined,
      }}
      aria-hidden="true"
      data-testid="mascot"
      data-mascot={choice ?? ''}
    >
      {umbrella && shelter && (
        <MascotUmbrella
          umbrella={umbrella}
          shelter={shelter}
          size={size}
          moving={appearance.animations ?? !reduced}
        />
      )}
      {choice && <MascotView choice={choice} size={size} />}
    </div>
  );
}

export function MascotView({
  choice,
  size,
  float = true,
  still = false,
}: {
  choice: string;
  /** The height; a wide mascot is drawn wider than this. */
  size: number;
  /** A gentle bob for still images; off for small previews. */
  float?: boolean;
  /** Show an animated mascot's first frame, so a page of previews is not all moving at once. */
  still?: boolean;
}) {
  const builtin = findBuiltin(choice);
  const uploadId = uploadIdOf(choice);
  const db = useDb();
  const upload = useLiveQuery(
    () => (uploadId ? db.mascots.get(uploadId) : undefined),
    [db, uploadId],
  );
  const uploadUrl = useMediaUrl(uploadId);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [choice]);
  const onError = useCallback(() => setFailed(true), []);

  if (failed || (builtin && !builtin.url) || (uploadId && uploadUrl === null)) {
    return <Studyfox size={size} className={float ? 'mascot-float' : undefined} />;
  }
  const url = builtin?.url ?? uploadUrl;
  if (!url) return null;
  return (
    <MascotImage
      src={url}
      width={Math.round(size * mascotAspect(choice))}
      height={size}
      animated={builtin?.animated ?? upload?.animated ?? false}
      float={float}
      still={still}
      onError={onError}
    />
  );
}

function MascotImage({
  src,
  width,
  height,
  animated,
  float,
  still,
  onError,
}: {
  src: string;
  width: number;
  height: number;
  animated: boolean;
  float: boolean;
  still: boolean;
  onError: () => void;
}) {
  const reduced = useReducedMotion();
  if (animated && (reduced || still)) {
    return <StillFrame src={src} width={width} height={height} onError={onError} />;
  }
  return (
    <img
      src={src}
      alt=""
      width={width}
      height={height}
      draggable={false}
      onError={onError}
      className={`size-full object-contain ${float && !animated ? 'mascot-float' : ''}`}
    />
  );
}

/** The first frame of an animated image, for people who asked their device for less motion. */
function StillFrame({
  src,
  width,
  height,
  onError,
}: {
  src: string;
  width: number;
  height: number;
  onError: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const target = canvas.current;
      const context = target?.getContext('2d');
      if (!target || !context) return;
      const scale = Math.min(
        target.width / image.naturalWidth,
        target.height / image.naturalHeight,
      );
      const w = image.naturalWidth * scale;
      const h = image.naturalHeight * scale;
      context.clearRect(0, 0, target.width, target.height);
      context.drawImage(image, (target.width - w) / 2, (target.height - h) / 2, w, h);
    };
    image.onerror = onError;
    image.src = src;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [src, onError]);
  const ratio = typeof window === 'undefined' ? 1 : Math.min(2, window.devicePixelRatio || 1);
  return (
    <canvas
      ref={canvas}
      width={Math.round(width * ratio)}
      height={Math.round(height * ratio)}
      className="size-full object-contain"
      data-still="true"
    />
  );
}
