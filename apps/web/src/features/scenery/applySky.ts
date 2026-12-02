import type { SceneId, Sky } from './sky.ts';

const VARIABLES = [
  '--sky-light',
  '--sky-darkness',
  '--sky-twilight',
  '--sky-sun',
  '--sky-sun-x',
  '--sky-sun-y',
] as const;

export interface SceneryState {
  scene: SceneId;
  sky: Sky;
  /** Whether the sky is a time picked by hand (it then changes quickly) rather than the real clock. */
  fixed: boolean;
  animated: boolean;
  paused: boolean;
  /** Strong wind: the rain slants and the clouds and visitors hurry. */
  windy?: boolean;
}

/** Writes the scene to `<html>`, where `scenery.css` reads it. Nothing else reads the raw settings. */
export function applySky(
  { scene, sky, fixed, animated, paused, windy = false }: SceneryState,
  root: HTMLElement = document.documentElement,
) {
  const { dataset, style } = root;
  dataset['scene'] = scene;
  dataset['skyStage'] = sky.stage;
  dataset['motion'] = animated ? 'on' : 'off';
  if (paused) dataset['paused'] = '';
  else delete dataset['paused'];
  if (fixed) dataset['skyFixed'] = '';
  else delete dataset['skyFixed'];
  if (windy) dataset['wind'] = '';
  else delete dataset['wind'];
  style.setProperty('--sky-light', sky.light.toFixed(3));
  style.setProperty('--sky-darkness', (1 - sky.light).toFixed(3));
  style.setProperty('--sky-twilight', sky.twilight.toFixed(3));
  style.setProperty('--sky-sun', sky.sun ? '1' : '0');
  if (sky.sunPosition) {
    style.setProperty('--sky-sun-x', `${sky.sunPosition.x.toFixed(2)}%`);
    style.setProperty(
      '--sky-sun-y',
      `calc(${sky.sunPosition.yPercent.toFixed(2)}% + ${sky.sunPosition.yPx.toFixed(2)}px)`,
    );
  } else {
    style.removeProperty('--sky-sun-x');
    style.removeProperty('--sky-sun-y');
  }
}

export function clearSky(root: HTMLElement = document.documentElement) {
  for (const name of ['scene', 'skyStage', 'motion', 'paused', 'skyFixed', 'wind'])
    delete root.dataset[name];
  for (const name of VARIABLES) root.style.removeProperty(name);
}
