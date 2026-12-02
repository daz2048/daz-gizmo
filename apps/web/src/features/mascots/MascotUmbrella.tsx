import { useId } from 'react';
import { useAppearance } from '../appearance/AppearanceContext.tsx';
import { sceneShown } from '../scenery/sky.ts';
import { useWeather } from '../weather/WeatherContext.tsx';
import { findUmbrella, shelterFor, type Shelter, type UmbrellaId } from './umbrellas.ts';

/** Whether it is raining on the mascot now, and so how its umbrella is drawn. */
export function useShelter(): Shelter | undefined {
  const { appearance } = useAppearance();
  const { weather } = useWeather();
  return shelterFor({
    scenery: appearance.background === 'scenery',
    sceneryScene: sceneShown(weather?.scene, appearance.scene),
    liveScene: weather?.scene,
  });
}

const EDGES = [6, 24, 42, 60, 78, 96, 114];
const CANOPY =
  'M6 50C8 22 34 6 60 6C86 6 112 22 114 50' +
  'Q105 43 96 50Q87 43 78 50Q69 43 60 50Q51 43 42 50Q33 43 24 50Q15 43 6 50Z';
const SPOTS: readonly [number, number][] = [
  [28, 38],
  [44, 24],
  [60, 14],
  [76, 24],
  [92, 38],
  [60, 36],
  [42, 42],
  [78, 42],
];
/** The little cloud sits above the canopy, in negative y, so the plain umbrella keeps the same frame. */
const CLOUD_HEIGHT = 40;

/**
 * An umbrella drawn from its catalogue colours. With `cloud` it has its own rain cloud dripping onto it, for when it
 * rains outside but the background shows no rain.
 */
export function UmbrellaArt({
  umbrella,
  cloud = false,
  className,
}: {
  umbrella: UmbrellaId;
  cloud?: boolean;
  className?: string;
}) {
  const { panels, trim, pattern } = findUmbrella(umbrella);
  const clip = useId();
  const top = cloud ? -CLOUD_HEIGHT : 0;
  return (
    <svg
      viewBox={`0 ${top} 120 ${96 - top}`}
      focusable="false"
      aria-hidden="true"
      className={className}
    >
      {cloud && (
        <g data-testid="umbrella-cloud">
          <g fill="#eef2f7" stroke="#9aa7b8" strokeWidth="1.5">
            <path d="M34 -10a10 10 0 0 1 6-17a14 14 0 0 1 26-3a11 11 0 0 1 20 7a8 8 0 0 1-2 13Z" />
          </g>
          <g fill="#60a5fa">
            {[44, 60, 76].map((x, i) => (
              <path
                key={x}
                className="mascot-umbrella-drip"
                style={{ animationDelay: `${i * 0.45}s` }}
                d={`M${x} -6q3 5 0 7q-3-2 0-7Z`}
              />
            ))}
            {[6, 114].map((x, i) => (
              <path
                key={x}
                className="mascot-umbrella-drip"
                style={{ animationDelay: `${0.2 + i * 0.7}s` }}
                d={`M${x} 52q3 5 0 7q-3-2 0-7Z`}
              />
            ))}
          </g>
        </g>
      )}
      <path
        d="M60 50V84Q60 92 67 92Q74 92 74 85"
        fill="none"
        stroke="#5b4636"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <clipPath id={clip}>
        <path d={CANOPY} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        {EDGES.slice(0, -1).map((x, i) => (
          <polygon
            key={x}
            points={`60,0 ${x},56 ${EDGES[i + 1]},56`}
            fill={panels[i % panels.length]}
          />
        ))}
        {pattern === 'dots' &&
          SPOTS.map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r="3" fill="#fff" />)}
        {pattern === 'stars' &&
          SPOTS.map(([x, y]) => (
            <path
              key={`${x},${y}`}
              d={`M${x} ${y - 4}L${x + 1.2} ${y - 1.2}L${x + 4} ${y}L${x + 1.2} ${y + 1.2}L${x} ${y + 4}L${x - 1.2} ${y + 1.2}L${x - 4} ${y}L${x - 1.2} ${y - 1.2}Z`}
              fill="#ffd166"
            />
          ))}
        <g stroke={trim} strokeWidth="1.2" opacity="0.5">
          {EDGES.slice(1, -1).map((x) => (
            <line key={x} x1="60" y1="6" x2={x} y2="50" />
          ))}
        </g>
      </g>
      <path d={CANOPY} fill="none" stroke={trim} strokeWidth="2" strokeLinejoin="round" />
      <path d="M60 6V1" stroke={trim} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** How wide the umbrella is, and how far it reaches above the mascot's box, as fractions of the mascot's height. */
const WIDTH = 0.85;
const VIEW_WIDTH = 120;
const CANOPY_BOTTOM = 50;
/** How much of the canopy dips into the mascot's box, over its head. */
const OVERLAP = 0.08;

/** How far the umbrella (and its cloud) reaches above a mascot `size` tall. */
export function umbrellaReach(size: number, cloud: boolean): number {
  const unit = (size * WIDTH) / VIEW_WIDTH;
  return Math.round(unit * (CANOPY_BOTTOM + (cloud ? CLOUD_HEIGHT : 0)) - size * OVERLAP);
}

/**
 * The umbrella over a mascot `size` tall. It is drawn behind the mascot (the parent isolates its stacking), so the
 * canopy shows above the head while the shaft hides behind the body.
 */
export function MascotUmbrella({
  umbrella,
  shelter,
  size,
  moving,
}: {
  umbrella: UmbrellaId;
  shelter: Shelter;
  size: number;
  moving: boolean;
}) {
  const cloud = shelter === 'cloud';
  const width = Math.round(size * WIDTH);
  return (
    <div
      className="mascot-umbrella pointer-events-none absolute -z-10"
      style={{ width, left: `calc(50% - ${width / 2}px)`, top: -umbrellaReach(size, cloud) }}
      data-testid="mascot-umbrella"
      data-umbrella={umbrella}
      data-shelter={shelter}
      data-moving={moving ? '' : undefined}
    >
      <UmbrellaArt umbrella={umbrella} cloud={cloud} className="block h-auto w-full" />
    </div>
  );
}
