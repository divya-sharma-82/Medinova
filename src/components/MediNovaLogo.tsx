import React, { useId } from 'react';

interface MediNovaLogoProps {
  size?: number;
  showText?: boolean;
  className?: string;
}

export const MediNovaLogo: React.FC<MediNovaLogoProps> = ({
  size = 34,
  showText = true,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `medinova-grad-${uid}`;
  const glowId = `medinova-glow-${uid}`;

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={gradId} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1D4ED8" />
            <stop offset="55%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#0D9488" />
          </linearGradient>
          <linearGradient id={glowId} x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="100%" stopColor="#2DD4BF" />
          </linearGradient>
        </defs>

        {/* Rounded shield frame */}
        <rect x="2" y="2" width="44" height="44" rx="13" fill={`url(#${gradId})`} />
        <rect
          x="3"
          y="3"
          width="42"
          height="42"
          rx="12"
          stroke={`url(#${glowId})`}
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />

        {/* Medical cross */}
        <path
          d="M20.5 11.5h7a2 2 0 0 1 2 2v5h5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-5v5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-5h-5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h5v-5a2 2 0 0 1 2-2Z"
          fill="#FFFFFF"
          fillOpacity="0.96"
        />

        {/* AI Neural network node constellation inside the cross */}
        <circle cx="24" cy="24" r="3.4" fill={`url(#${gradId})`} />
        <line x1="24" y1="20.6" x2="24" y2="15.8" stroke="#1D4ED8" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="24" y1="27.4" x2="24" y2="32.2" stroke="#0D9488" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="20.6" y1="24" x2="15.8" y2="24" stroke="#2563EB" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="27.4" y1="24" x2="32.2" y2="24" stroke="#0D9488" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="24" cy="15.2" r="1.8" fill="#1D4ED8" />
        <circle cx="24" cy="32.8" r="1.8" fill="#0D9488" />
        <circle cx="15.2" cy="24" r="1.8" fill="#2563EB" />
        <circle cx="32.8" cy="24" r="1.8" fill="#0D9488" />
      </svg>

      {showText && (
        <span className="font-display whitespace-nowrap text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          MediNova{' '}
          <span className="bg-gradient-to-r from-blue-600 to-teal-500 bg-clip-text text-transparent dark:from-sky-400 dark:to-teal-300">
            AI
          </span>
        </span>
      )}
    </span>
  );
};
