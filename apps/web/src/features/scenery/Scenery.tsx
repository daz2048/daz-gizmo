import { useEffect, useState } from 'react';
import { useAppearance } from '../appearance/AppearanceContext.tsx';
import { useWeather } from '../weather/WeatherContext.tsx';
import { applySky, clearSky } from './applySky.ts';
import { prefersReducedMotion } from './motion.ts';
import { clockPeriods, computeSky, fixedSky, isClockDay, sceneShown } from './sky.ts';
import { OwlHollow, WeatherVisitors } from './Visitors.tsx';
import './scenery.css';

function useHidden(): boolean {
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const onChange = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return hidden;
}

/** The animated sky. Rendered only while the background is "Scenery"; it is decoration, so it is hidden from assistive technology. */
export default function Scenery({ studying }: { studying: boolean }) {
  const { appearance } = useAppearance();
  const hidden = useHidden();
  const { calmWhileStudying } = appearance;
  // With fresh live weather the scene and sky follow it; otherwise they are the ones picked by hand.
  const { weather } = useWeather();
  const scene = sceneShown(weather?.scene, appearance.scene);
  const time = weather ? 'live' : appearance.time;
  const windy = weather ? (weather.windy ?? false) : appearance.windy;
  const animated = appearance.animations ?? !prefersReducedMotion();
  const paused = hidden || (studying && calmWhileStudying);

  useEffect(() => {
    const update = () => {
      const now = new Date();
      const sky = weather
        ? computeSky(now.getTime() / 1000, weather.periods, weather.isDay)
        : time === 'live'
          ? computeSky(now.getTime() / 1000, clockPeriods(now), isClockDay(now))
          : fixedSky(time);
      applySky({ scene, sky, fixed: time !== 'live', animated, paused, windy });
    };
    update();
    const timer = time === 'live' ? window.setInterval(update, 60_000) : undefined;
    return () => window.clearInterval(timer);
  }, [scene, time, weather, animated, paused, windy]);

  useEffect(() => clearSky, []);

  return (
    <>
      <div className="scenery-back" aria-hidden="true" data-testid="scenery">
        <div className="scenery-daylight" />
        <div className="scenery-twilight" />
        <div className="scenery-sun" />
        <div className="scenery-stars">
          <div className="scenery-shooting-star" />
          <div className="scenery-ufo" />
        </div>
        <div className="scenery-moon" />
        <div className="scenery-clouds" />
        <OwlHollow />
      </div>
      <div className="scenery-front" aria-hidden="true">
        <div className="scenery-particles" />
        <div className="scenery-visitor scenery-birds">
          <svg
            viewBox="0 0 100 48"
            focusable="false"
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
          >
            <g className="scenery-wings">
              <path d="M4 12Q18 4 28 20Q38 4 52 12M54 30Q64 22 73 36Q82 22 94 30" />
            </g>
          </svg>
        </div>
        <div className="scenery-visitor scenery-frog">
          <svg viewBox="0 0 80 60" focusable="false">
            <ellipse cx="40" cy="54" rx="32" ry="4" fill="#86ddeb55" />
            <path
              d="M25 35Q2 32 12 49L4 52H28M55 35Q78 32 68 49L76 52H52"
              fill="#4ba967"
              stroke="#234e43"
              strokeWidth="2"
            />
            <ellipse cx="40" cy="35" rx="23" ry="18" fill="#71c76e" />
            <ellipse cx="40" cy="41" rx="14" ry="10" fill="#c6e992" />
            <g fill="#8cda7b" stroke="#234e43" strokeWidth="2">
              <circle cx="26" cy="19" r="10" />
              <circle cx="54" cy="19" r="10" />
            </g>
            <g fill="#f4ffe6">
              <circle cx="26" cy="18" r="6" />
              <circle cx="54" cy="18" r="6" />
            </g>
            <g fill="#172d32">
              <circle cx="28" cy="18" r="3" />
              <circle cx="56" cy="18" r="3" />
            </g>
            <path
              d="M29 32Q40 40 51 32"
              fill="none"
              stroke="#234e43"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="scenery-visitor scenery-butterfly">
          <svg viewBox="0 0 64 56" focusable="false">
            <g className="scenery-wings" fill="#ffc568" stroke="#d27a66" strokeWidth="2">
              <path d="M31 28C4 -8 0 8 8 28C0 50 22 57 31 31M33 28C60 -8 64 8 56 28C64 50 42 57 33 31" />
            </g>
            <path
              d="M32 18V42M32 20L25 12M32 20L39 12"
              stroke="#41354e"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="scenery-visitor scenery-snow-crystal">
          <svg
            viewBox="0 0 60 60"
            focusable="false"
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M30 4V56M7 17L53 43M7 43L53 17M23 9L30 16L37 9M23 51L30 44L37 51M8 25L19 24L18 13M42 47L41 36L52 35M8 35L19 36L18 47M42 13L41 24L52 25" />
          </svg>
        </div>
        <div className="scenery-visitor scenery-fireflies" />
        <WeatherVisitors />
        <div className="scenery-visitor scenery-leaf">
          <svg viewBox="0 0 64 48" focusable="false">
            <path d="M8 38Q3 4 54 6Q60 40 8 38" fill="#d7a75c" stroke="#90643b" strokeWidth="2" />
            <path
              d="M2 44L48 12M16 32L14 20M25 25L24 13M24 25L40 28M34 19L47 20"
              fill="none"
              stroke="#90643b"
              strokeWidth="2"
            />
          </svg>
        </div>
      </div>
    </>
  );
}
