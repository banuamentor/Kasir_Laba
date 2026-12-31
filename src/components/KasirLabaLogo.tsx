import { useId } from 'react';

interface KasirLabaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  iconOnly?: boolean;
  className?: string;
}

const SIZE_CONFIG = {
  sm: {
    box: 'h-7 w-7',
    text: 'text-base',
    gap: 'gap-2',
  },
  md: {
    box: 'h-8 w-8 sm:h-9 sm:w-9',
    text: 'text-lg sm:text-xl',
    gap: 'gap-2.5',
  },
  lg: {
    box: 'h-10 w-10',
    text: 'text-2xl',
    gap: 'gap-3',
  },
} as const;

export function KasirLabaMark({ className = 'h-8 w-8' }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const bgId = `kl-bg-${uid}`;
  const shineId = `kl-shine-${uid}`;

  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={bgId} x1="2" y1="2" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="48%" stopColor="#047857" />
          <stop offset="100%" stopColor="#064E3B" />
        </linearGradient>
        <linearGradient id={shineId} x1="4" y1="2" x2="26" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Rounded squircle emblem */}
      <rect x="1" y="1" width="38" height="38" rx="10.5" fill={`url(#${bgId})`} />
      <rect x="1.5" y="1.5" width="37" height="37" rx="10" stroke={`url(#${shineId})`} strokeWidth="1" />

      {/* Minimalist POS receipt card silhouette */}
      <path
        d="M11 10.5C11 9.67157 11.6716 9 12.5 9H27.5C28.3284 9 29 9.67157 29 10.5V29.8C29 30.39 28.35 30.75 27.85 30.43L25.5 28.9L23.15 30.43C22.75 30.69 22.25 30.69 21.85 30.43L20 29.22L18.15 30.43C17.75 30.69 17.25 30.69 16.85 30.43L14.5 28.9L12.15 30.43C11.65 30.75 11 30.39 11 29.8V10.5Z"
        fill="#FFFFFF"
        fillOpacity="0.15"
      />

      {/* Ascending profit bars inside receipt */}
      <rect x="13.5" y="21" width="3.2" height="5.5" rx="1.2" fill="#A7F3D0" />
      <rect x="18.4" y="17.5" width="3.2" height="9" rx="1.2" fill="#D1FAE5" />
      <rect x="23.3" y="13.5" width="3.2" height="13" rx="1.2" fill="#FFFFFF" />

      {/* Clean upward profit trend line & arrowhead */}
      <path
        d="M13.5 17.5L18.8 14L25.2 10.8"
        stroke="#6EE7B7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M22.3 10.2H25.7V13.6"
        stroke="#6EE7B7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function KasirLabaLogo({
  size = 'md',
  iconOnly = false,
  className = '',
}: KasirLabaLogoProps) {
  const cfg = SIZE_CONFIG[size];

  if (iconOnly) {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`}>
        <KasirLabaMark className={cfg.box} />
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center whitespace-nowrap shrink-0 ${cfg.gap} ${className}`}>
      <KasirLabaMark className={cfg.box} />
      <span className={`font-display font-extrabold tracking-tight leading-none ${cfg.text}`}>
        <span className="text-slate-950">Kasir</span>
        <span className="text-emerald-700">Laba</span>
      </span>
    </span>
  );
}
