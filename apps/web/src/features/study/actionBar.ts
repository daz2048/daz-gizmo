/** On a phone the main action sticks to the bottom of the screen, where the thumb is; from md up it is an ordinary row. */
export const actionBar =
  'sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none dark:border-slate-800 dark:bg-slate-950/95';

/** Keyboard shortcut hints mean nothing on a touch screen. */
export const keyHint = 'text-xs opacity-80 pointer-coarse:hidden';
