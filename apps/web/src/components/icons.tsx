import type { SVGProps } from 'react';

/**
 * Original icons for this app: simple shapes with soft gradients, drawn on a 32 px grid. They are decorative
 * (the visible text or an aria-label names the control), so each is hidden from assistive technology.
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 24, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

const Defs = ({ id, from, to }: { id: string; from: string; to: string }) => (
  <defs>
    <linearGradient id={id} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
      <stop stopColor={from} />
      <stop offset="1" stopColor={to} />
    </linearGradient>
  </defs>
);

export const HomeIcon = (p: IconProps) => (
  <Svg {...p}>
    <Defs id="ic-home" from="#fb923c" to="#f43f5e" />
    <path d="M5 15 16 5l11 10-2 2.2L16 9.3 7 17.2z" fill="url(#ic-home)" />
    <path
      d="M8 16.5 16 10l8 6.5V26a1.5 1.5 0 0 1-1.5 1.5h-4V20h-5v7.5h-4A1.5 1.5 0 0 1 8 26z"
      fill="#60a5fa"
    />
  </Svg>
);

export const SocialIcon = (p: IconProps) => (
  <Svg {...p}>
    <Defs id="ic-social" from="#818cf8" to="#7c3aed" />
    <circle cx="16" cy="9" r="5" fill="#f472b6" />
    <path
      d="M6 26c0-5.5 4.5-9 10-9s10 3.5 10 9c0 1.1-.9 2-2 2H8c-1.1 0-2-.9-2-2z"
      fill="url(#ic-social)"
    />
  </Svg>
);

export const DecksIcon = (p: IconProps) => (
  <Svg {...p}>
    <Defs id="ic-decks" from="#fde047" to="#fb923c" />
    <path
      d="M3 9a2.5 2.5 0 0 1 2.5-2.5H12l2.5 3H26.5A2.5 2.5 0 0 1 29 12v13a2.5 2.5 0 0 1-2.5 2.5h-21A2.5 2.5 0 0 1 3 25z"
      fill="url(#ic-decks)"
    />
    <path
      d="M3 14h26v11a2.5 2.5 0 0 1-2.5 2.5h-21A2.5 2.5 0 0 1 3 25z"
      fill="#fbbf24"
      opacity=".85"
    />
  </Svg>
);

export const PublicIcon = (p: IconProps) => (
  <Svg {...p}>
    <Defs id="ic-public" from="#38bdf8" to="#2563eb" />
    <circle cx="16" cy="16" r="12.5" fill="url(#ic-public)" />
    <path
      d="M9 11c3-1 4 1 6 1s1 3-1 4-1 3-3 3-3-3-4-5zm10 8c2-1 4 0 5 2-1.5 3-3.5 4.5-6 5-1.5-3-1.5-5 1-7z"
      fill="#34d399"
    />
  </Svg>
);

export const GroupsIcon = (p: IconProps) => (
  <Svg {...p}>
    <Defs id="ic-groups" from="#a78bfa" to="#6d28d9" />
    <path
      d="M16 4C9 4 3.5 8.5 3.5 14.5c0 3 1.4 5.6 3.7 7.5L6 28l5.5-3c1.4.4 3 .6 4.5.6 7 0 12.5-4.5 12.5-10.1S23 4 16 4z"
      fill="url(#ic-groups)"
    />
    <circle cx="11" cy="15" r="1.7" fill="#fff" />
    <circle cx="16" cy="15" r="1.7" fill="#fff" />
    <circle cx="21" cy="15" r="1.7" fill="#fff" />
  </Svg>
);

export const ProfileIcon = (p: IconProps) => (
  <Svg {...p}>
    <Defs id="ic-profile" from="#fb7185" to="#9f1239" />
    <circle cx="16" cy="16" r="13" fill="url(#ic-profile)" />
    <circle cx="16" cy="13" r="4.5" fill="#fff" opacity=".9" />
    <path
      d="M7.5 24.5c1.5-4 4.8-5.5 8.5-5.5s7 1.5 8.5 5.5a12 12 0 0 1-17 0z"
      fill="#fff"
      opacity=".9"
    />
  </Svg>
);

export const StudyIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="9" width="24" height="15" rx="7.5" fill="currentColor" opacity=".25" />
    <rect x="3" y="8" width="26" height="16" rx="8" fill="#818cf8" />
    <path d="M10 13v6M7 16h6" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    <circle cx="21" cy="14.5" r="1.6" fill="#fff" />
    <circle cx="24.5" cy="17.5" r="1.6" fill="#fff" />
  </Svg>
);

export const PlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M16 6v20M6 16h20" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
  </Svg>
);

export const UploadIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M16 21V6m0 0-6 6m6-6 6 6M6 22v2.5A1.5 1.5 0 0 0 7.5 26h17a1.5 1.5 0 0 0 1.5-1.5V22"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const PasteIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M9 4h9l6 6v16a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <path
      d="M12 16h8M12 21h8M12 11h3"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  </Svg>
);

export const VideoIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="7" width="25" height="18" rx="5" stroke="currentColor" strokeWidth="2.2" />
    <path d="m13.5 12 7 4-7 4z" fill="currentColor" />
  </Svg>
);

export const ChevronDownIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="m8 12 8 8 8-8"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ChevronRightIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="m12 8 8 8-8 8"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const BellIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M16 5a7 7 0 0 0-7 7v5l-2.5 4h19L23 17v-5a7 7 0 0 0-7-7z"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <path d="M13 25a3 3 0 0 0 6 0" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </Svg>
);

export const HistoryIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M6 16a10 10 0 1 0 3-7.1M6 6v5h5M16 10v6l4 2.5"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const GemIcon = (p: IconProps) => (
  <Svg {...p}>
    <Defs id="ic-gem" from="#c084fc" to="#6d28d9" />
    <path d="m9 6h14l5 7-12 14L4 13z" fill="url(#ic-gem)" />
    <path
      d="M4 13h24M12 6l-2 7 6 14 6-14-2-7"
      stroke="#fff"
      strokeOpacity=".55"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </Svg>
);

export const FlameIcon = (p: IconProps) => (
  <Svg {...p}>
    <Defs id="ic-flame" from="#fde047" to="#ef4444" />
    <path
      d="M17 3c1 5 7 7.5 7 14a8 8 0 0 1-16 0c0-3 1.5-5 3-6.5.2 2 1 3 2.2 3.5C13 10 15 7 17 3z"
      fill="url(#ic-flame)"
    />
  </Svg>
);

const GEM_COLOURS = {
  flame: ['#fde047', '#ef4444'],
  topaz: ['#fde68a', '#d97706'],
  sapphire: ['#7dd3fc', '#1d4ed8'],
  amethyst: ['#c4b5fd', '#6d28d9'],
  pearl: ['#fbcfe8', '#db2777'],
} as const;

/** A day's streak tier: the plain flame for the first tier, a faceted gem holding a flame for the rest. */
export const StreakGemIcon = ({ tier, ...p }: IconProps & { tier: keyof typeof GEM_COLOURS }) => {
  if (tier === 'flame') return <FlameIcon {...p} />;
  const [from, to] = GEM_COLOURS[tier];
  return (
    <Svg {...p}>
      <Defs id={`ic-streak-${tier}`} from={from} to={to} />
      <path
        d="M10 3h12l7 7v12l-7 7H10l-7-7V10z"
        fill={`url(#ic-streak-${tier})`}
        stroke="#fff"
        strokeOpacity=".55"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M17 7c.7 3.5 5 5.2 5 9.6a6 6 0 0 1-12 0c0-2.2 1-3.700 2.200-4.800.2 1.500.800 2.200 1.700 2.600C14.500 12.300 15.800 9.800 17 7z"
        fill="#fff"
        fillOpacity=".85"
      />
    </Svg>
  );
};

export const MenuIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M6 9h20M6 16h20M6 23h20"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
    />
  </Svg>
);

export const CloseIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m8 8 16 16M24 8 8 24" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
  </Svg>
);

export const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="14" cy="14" r="8" stroke="currentColor" strokeWidth="2.4" />
    <path d="m20 20 7 7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
  </Svg>
);

export const SunIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="16" cy="16" r="5.5" stroke="currentColor" strokeWidth="2.3" />
    <path
      d="M16 3.5v3M16 25.5v3M3.5 16h3M25.5 16h3M7.2 7.2l2.1 2.1M22.7 22.7l2.1 2.1M7.2 24.8l2.1-2.1M22.7 9.3l2.1-2.1"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
    />
  </Svg>
);

export const MoonIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M25 19.5A10.5 10.5 0 0 1 12.5 7a10.5 10.5 0 1 0 12.5 12.5z"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinejoin="round"
    />
  </Svg>
);

export const DeviceIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="6" width="24" height="16" rx="3" stroke="currentColor" strokeWidth="2.3" />
    <path d="M11 27h10M16 22v5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
  </Svg>
);

export const SoundIcon = ({ playing, ...p }: IconProps & { playing?: boolean }) => (
  <Svg {...p}>
    <path
      d="M5 12.5h4.5L16 7v18l-6.5-5.5H5z"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinejoin="round"
    />
    {playing ? (
      <path
        d="M20.5 12a5.5 5.5 0 0 1 0 8M24 8.5a10.5 10.5 0 0 1 0 15"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    ) : (
      <path
        d="m21 13 6 6M27 13l-6 6"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    )}
  </Svg>
);

export const GlobeIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="16" cy="16" r="11" stroke="currentColor" strokeWidth="2.3" />
    <path
      d="M5 16h22M16 5c3.5 3.2 5 6.8 5 11s-1.5 7.8-5 11c-3.5-3.2-5-6.8-5-11s1.5-7.8 5-11z"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinejoin="round"
    />
  </Svg>
);

export const BackIcon = (p: IconProps) => (
  <Svg {...p}>
    <path
      d="M19 8 11 16l8 8"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

/** Round progress badge used for "Jump back in" cards. */
export const DeckBadgeIcon = ({ size = 40, ...p }: IconProps) => (
  <Svg size={size} {...p}>
    <Defs id="ic-badge" from="#34d399" to="#059669" />
    <path d="M16 2.5 26.5 8v12L16 29.5 5.5 20V8z" fill="url(#ic-badge)" />
    <path
      d="M12 20c0-4 2-6 4-8 2 2 4 4 4 8M16 20v-4"
      stroke="#fff"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </Svg>
);

export const SettingsIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle
      cx="16"
      cy="16"
      r="11.5"
      stroke="currentColor"
      strokeWidth="3.4"
      strokeDasharray="3 3.04"
    />
    <circle cx="16" cy="16" r="8" stroke="currentColor" strokeWidth="2.4" />
    <circle cx="16" cy="16" r="3" stroke="currentColor" strokeWidth="2.4" />
  </Svg>
);
