const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** Animations default to off for people whose device asks for reduced motion; an explicit choice wins. */
export const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;
