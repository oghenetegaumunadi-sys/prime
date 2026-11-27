import React, { useId } from 'react';

interface PrimeLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'h-6 w-6', text: 'text-base' },
  md: { box: 'h-7 w-7', text: 'text-lg' },
  lg: { box: 'h-9 w-9', text: 'text-xl' },
};

export function PrimeLogo({
  size = 'md',
  showWordmark = true,
  className = '',
}: PrimeLogoProps) {
  const gradId = useId();
  const dims = SIZE_MAP[size];

  return (
    <span
      className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className={`${dims.box} shrink-0`}
      >
        <defs>
          <linearGradient
            id={gradId}
            x1="2"
            y1="2"
            x2="30"
            y2="30"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1E40AF" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8" fill={`url(#${gradId})`} />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M8.5 9.25C8.5 8.2835 9.2835 7.5 10.25 7.5H17.5C20.8137 7.5 23.5 10.1863 23.5 13.5C23.5 16.8137 20.8137 19.5 17.5 19.5H12V22.75C12 23.7165 11.2165 24.5 10.25 24.5C9.2835 24.5 8.5 23.7165 8.5 22.75V9.25ZM12 10.9V16.1H17.3C18.7912 16.1 20 14.9359 20 13.5C20 12.0641 18.7912 10.9 17.3 10.9H12Z"
          fill="#FFFFFF"
        />
        <rect x="14.5" y="21.3" width="9" height="3.2" rx="1.6" fill="#93C5FD" />
      </svg>
      {showWordmark && (
        <span
          className={`font-display ${dims.text} font-bold tracking-tight text-slate-900 dark:text-white`}
        >
          Prime
        </span>
      )}
    </span>
  );
}
