import type { SceneId } from '../scenery/sky.ts';

const CLOUD = 'M7 20a4 4 0 1 1 1-7.9A5 5 0 0 1 17.6 14H18a3 3 0 0 1 0 6Z';
const RAYS = 'M12 2v2m-7 1 1.5 1.5M2 12h2m15-7-1.5 1.5M20 12h2';

/** A small outline icon for the weather, day or night. Decorative: the text next to it says the same. */
export function WeatherIcon({
  scene,
  isDay,
  size = 20,
}: {
  scene: SceneId;
  isDay: boolean;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      {scene === 'clear' &&
        (isDay ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        ) : (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        ))}
      {scene === 'partly-cloudy' &&
        (isDay ? (
          <>
            <path d={RAYS} />
            <path d={`M8 11a4 4 0 1 1 8 0M${CLOUD.slice(1)}`} />
          </>
        ) : (
          <>
            <path d="M18 4.2A4 4 0 0 0 12.8 9.4 4 4 0 0 0 20 7.5 4 4 0 0 1 18 4.2Z" />
            <path d={CLOUD} />
          </>
        ))}
      {scene === 'cloudy' && <path d={CLOUD} />}
      {scene === 'fog' && <path d="M4 8h16M6 12h12M4 16h16M8 20h8" />}
      {scene === 'drizzle' && (
        <>
          <path d="M7 15a4 4 0 1 1 1-7.9A5 5 0 0 1 17.6 9H18a3 3 0 0 1 0 6" />
          <path d="M8 18v1m4 1v1m4-3v1" />
        </>
      )}
      {(scene === 'rain' || scene === 'heavy-rain') && (
        <>
          <path d="M7 15a4 4 0 1 1 1-7.9A5 5 0 0 1 17.6 9H18a3 3 0 0 1 0 6" />
          <path
            d={
              scene === 'rain'
                ? 'm8 18-1 3m5-3-1 3m5-3-1 3'
                : 'm7 17-1.5 4.5m4-4.5L8 21.5m4-4.5-1.5 4.5m4-4.5L13 21.5m4-4.5-1.5 4.5'
            }
          />
        </>
      )}
      {scene === 'snow' && (
        <>
          <path d="M7 15a4 4 0 1 1 1-7.9A5 5 0 0 1 17.6 9H18a3 3 0 0 1 0 6" />
          <path d="M8 18h.01M12 20h.01M16 18h.01M12 16h.01" />
        </>
      )}
      {scene === 'storm' && (
        <>
          <path d="M7 15a4 4 0 1 1 1-7.9A5 5 0 0 1 17.6 9H18a3 3 0 0 1 0 6" />
          <path d="m13 14-3 4h4l-3 4" />
        </>
      )}
    </svg>
  );
}
