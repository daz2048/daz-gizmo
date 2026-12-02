/**
 * The weather's extra visitors: our own simple drawings. `scenery.css` decides which one walks or flies past for the
 * current scene, wind and time of day; they are invisible unless their animation runs.
 */

function Duck({ x = 0, y = 0, scale = 1 }: { x?: number; y?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className="scenery-waddle">
        <path d="M8 34L1 27L13 31" fill="#ffd84d" stroke="#b8860b" strokeWidth="2" />
        <ellipse cx="28" cy="38" rx="21" ry="13" fill="#ffd84d" stroke="#b8860b" strokeWidth="2" />
        <circle cx="47" cy="21" r="10" fill="#ffd84d" stroke="#b8860b" strokeWidth="2" />
        <path d="M55 20L64 23L55 26Z" fill="#ff9f1c" stroke="#c96f00" strokeWidth="1.5" />
        <circle cx="50" cy="18" r="2" fill="#222" />
        <path d="M13 36Q23 28 33 38" fill="none" stroke="#b8860b" strokeWidth="2" />
        <path
          d="M22 50v4h-4M34 50v4h-4"
          stroke="#ff9f1c"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}

export function WeatherVisitors() {
  return (
    <>
      <div className="scenery-visitor scenery-walker scenery-snail">
        <svg viewBox="0 0 70 44" focusable="false">
          <path
            d="M6 40Q4 33 12 33H52Q64 33 66 40Z"
            fill="#d9b48f"
            stroke="#8a6440"
            strokeWidth="2"
          />
          <path
            d="M58 34L62 22M54 34L55 22"
            stroke="#8a6440"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="62" cy="21" r="2" fill="#3b2a1e" />
          <circle cx="55" cy="21" r="2" fill="#3b2a1e" />
          <circle cx="30" cy="21" r="14" fill="#e59a5b" stroke="#8a4b25" strokeWidth="2" />
          <path
            d="M30 21m-2 0a2 2 0 1 1 4 0a5 5 0 1 1-9 0a8 8 0 1 1 15 2"
            fill="none"
            stroke="#8a4b25"
            strokeWidth="2"
          />
        </svg>
      </div>
      <div className="scenery-visitor scenery-walker scenery-duck">
        <svg viewBox="0 0 66 58" focusable="false">
          <Duck />
        </svg>
      </div>
      <div className="scenery-visitor scenery-walker scenery-ducklings">
        <svg viewBox="0 0 200 66" focusable="false">
          <Duck x={6} y={36} scale={0.48} />
          <Duck x={42} y={36} scale={0.48} />
          <Duck x={78} y={36} scale={0.48} />
          <Duck x={118} y={6} scale={1.05} />
        </svg>
      </div>
      <div className="scenery-visitor scenery-kite">
        <svg viewBox="0 0 70 112" focusable="false">
          <path d="M35 2L60 30L35 70L10 30Z" fill="#ff6b6b" stroke="#a83232" strokeWidth="2" />
          <path d="M35 2V70M10 30H60" stroke="#a83232" strokeWidth="1.5" />
          <path
            d="M35 70Q28 80 36 88Q44 96 34 108"
            fill="none"
            stroke="#a83232"
            strokeWidth="1.5"
          />
          <path d="M30 82l7 2-7 3zM33 98l7 2-7 3z" fill="#ffd166" />
        </svg>
      </div>
      <div className="scenery-visitor scenery-walker scenery-rabbit">
        <svg viewBox="0 0 70 60" focusable="false">
          <g fill="#f4f1ec" stroke="#8d8a85" strokeWidth="2">
            <path d="M46 25Q40 4 46 4Q52 6 50 23M53 24Q54 4 60 6Q63 10 56 26" />
            <circle cx="10" cy="42" r="5" />
            <ellipse cx="30" cy="44" rx="20" ry="14" />
            <circle cx="50" cy="33" r="10" />
          </g>
          <circle cx="54" cy="31" r="1.8" fill="#333" />
          <circle cx="59.5" cy="35" r="1.5" fill="#e88a9a" />
        </svg>
      </div>
      <div className="scenery-visitor scenery-owl">
        <svg viewBox="0 0 90 60" focusable="false">
          <g className="scenery-wings" fill="#a68866" stroke="#5c4630" strokeWidth="2">
            <path d="M45 30Q20 8 2 22Q22 26 40 40M45 30Q70 8 88 22Q68 26 50 40" />
          </g>
          <ellipse
            cx="45"
            cy="34"
            rx="12"
            ry="15"
            fill="#b89672"
            stroke="#5c4630"
            strokeWidth="2"
          />
          <circle cx="40" cy="30" r="4.5" fill="#fff6c8" />
          <circle cx="50" cy="30" r="4.5" fill="#fff6c8" />
          <circle cx="40" cy="30" r="2" fill="#222" />
          <circle cx="50" cy="30" r="2" fill="#222" />
          <path d="M43 35L45 39L47 35Z" fill="#e0a640" />
        </svg>
      </div>
      <div className="scenery-visitor scenery-walker scenery-hedgehog">
        <svg viewBox="0 0 80 50" focusable="false">
          <path
            d="M6 42L4 31L12 29L10 19L20 19L22 9L30 13L36 5L40 13L48 9L50 19L58 17L58 42Z"
            fill="#5d4128"
            stroke="#3a2818"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M52 24Q66 26 74 37Q72 43 60 43H40Q44 28 52 24Z"
            fill="#e3c39d"
            stroke="#8a6a48"
            strokeWidth="2"
          />
          <circle cx="74" cy="37" r="2.5" fill="#222" />
          <circle cx="62" cy="31" r="1.8" fill="#222" />
          <path d="M24 44v3M50 44v3" stroke="#3a2818" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
      <div className="scenery-visitor scenery-walker scenery-sheep">
        <svg viewBox="0 0 80 60" focusable="false">
          <path
            d="M22 46v10M30 46v10M50 46v10M58 46v10"
            stroke="#3b3b3b"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <g fill="#fbfaf6" stroke="#b9b5aa" strokeWidth="2">
            <circle cx="22" cy="34" r="10" />
            <circle cx="34" cy="26" r="11" />
            <circle cx="48" cy="26" r="11" />
            <circle cx="58" cy="36" r="10" />
            <circle cx="24" cy="44" r="7" />
            <circle cx="40" cy="40" r="12" />
          </g>
          <ellipse cx="66" cy="29" rx="8" ry="10" fill="#3b3b3b" />
          <circle cx="69" cy="27" r="1.8" fill="#fff" />
        </svg>
      </div>
    </>
  );
}

/** A tree with a hollow where an owl peeps out during a storm; it stands behind the page. */
export function OwlHollow() {
  return (
    <div className="scenery-visitor scenery-owl-hollow">
      <svg viewBox="0 0 80 140" focusable="false">
        <path
          d="M18 140V20Q18 6 30 4H50Q62 6 62 20V140Z"
          fill="#6b4a32"
          stroke="#3d2a1c"
          strokeWidth="2"
        />
        <path
          d="M28 34Q32 28 30 20M50 120Q46 112 52 104"
          stroke="#3d2a1c"
          strokeWidth="2"
          fill="none"
        />
        <ellipse cx="40" cy="80" rx="15" ry="19" fill="#1d130c" />
        <g className="scenery-owl-face">
          <path d="M30 70L33 63L37 68M50 70L47 63L43 68" fill="#9c7a5a" />
          <ellipse cx="40" cy="82" rx="12" ry="14" fill="#9c7a5a" />
          <g className="scenery-blink">
            <circle cx="35" cy="78" r="5" fill="#fff6c8" />
            <circle cx="45" cy="78" r="5" fill="#fff6c8" />
            <circle cx="35" cy="78" r="2.4" fill="#1d130c" />
            <circle cx="45" cy="78" r="2.4" fill="#1d130c" />
          </g>
          <path d="M38 84L40 88L42 84Z" fill="#e0a640" />
        </g>
      </svg>
    </div>
  );
}
