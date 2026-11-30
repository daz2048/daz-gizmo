import type { SVGProps } from 'react';

/** The Studyfox mascot: an original fox reading a book. Decorative; the page text carries the meaning. */
export function Studyfox({ size = 160, ...rest }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 160 160"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <defs>
        <linearGradient
          id="fox-fur"
          x1="30"
          y1="20"
          x2="130"
          y2="130"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#fdba74" />
          <stop offset="1" stopColor="#f97316" />
        </linearGradient>
        <linearGradient
          id="fox-book"
          x1="40"
          y1="95"
          x2="120"
          y2="150"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#818cf8" />
          <stop offset="1" stopColor="#6d28d9" />
        </linearGradient>
      </defs>
      <ellipse cx="80" cy="150" rx="40" ry="6" fill="#94a3b8" opacity=".25" />
      <path d="M118 112c18-4 26-20 20-34 8 18-2 34-22 40z" fill="#f97316" />
      <path d="M121 100c8 0 14-6 16-14-1 10-6 18-16 22z" fill="#fff" />
      <path d="M36 62 30 18l36 22zM124 62l6-44-36 22z" fill="url(#fox-fur)" />
      <path d="M40 54 37 29l20 12zM120 54l3-25-20 12z" fill="#7c2d12" opacity=".75" />
      <path
        d="M80 36c-30 0-50 16-50 38 0 16 10 28 26 34l24 6 24-6c16-6 26-18 26-34 0-22-20-38-50-38z"
        fill="url(#fox-fur)"
      />
      <path
        d="M30 78c10 6 22 12 32 22 6 4 12 6 18 6s12-2 18-6c10-10 22-16 32-22-2 20-14 32-30 36l-20 4-20-4C44 110 32 98 30 78z"
        fill="#fff"
      />
      <ellipse cx="62" cy="72" rx="6" ry="7.5" fill="#1e293b" />
      <ellipse cx="98" cy="72" rx="6" ry="7.5" fill="#1e293b" />
      <circle cx="64" cy="69.5" r="2" fill="#fff" />
      <circle cx="100" cy="69.5" r="2" fill="#fff" />
      <path d="M72 88h16l-8 9z" fill="#1e293b" />
      <path
        d="M80 97v4M72 102c4 3 12 3 16 0"
        stroke="#1e293b"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="46" cy="88" r="5" fill="#fb7185" opacity=".35" />
      <circle cx="114" cy="88" r="5" fill="#fb7185" opacity=".35" />
      <path
        d="M38 118c14-8 28-6 42 4 14-10 28-12 42-4v26c-14-8-28-6-42 4-14-10-28-12-42-4z"
        fill="url(#fox-book)"
      />
      <path d="M80 122v26" stroke="#fff" strokeWidth="2.5" opacity=".7" />
      <path
        d="M48 128c9-3 19-1 26 5M48 136c9-3 19-1 26 5M112 128c-9-3-19-1-26 5M112 136c-9-3-19-1-26 5"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".55"
      />
    </svg>
  );
}
