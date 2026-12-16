import React from 'react';

interface LifePulseLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  tagline?: string;
  inverted?: boolean;
  className?: string;
}

export const LifePulseLogo: React.FC<LifePulseLogoProps> = ({
  size = 'md',
  showTagline = false,
  tagline = 'Clinical Access & Triage',
  inverted = false,
  className = '',
}) => {
  const iconBoxClass =
    size === 'sm'
      ? 'h-9 w-9 rounded-xl'
      : size === 'lg'
        ? 'h-12 w-12 rounded-2xl'
        : 'h-10 w-10 rounded-xl';

  const svgSizeClass =
    size === 'sm'
      ? 'h-5 w-5'
      : size === 'lg'
        ? 'h-7 w-7'
        : 'h-6 w-6';

  const titleClass =
    size === 'sm'
      ? 'text-[17px]'
      : size === 'lg'
        ? 'text-[22px]'
        : 'text-[19px]';

  const uid = React.useId().replace(/:/g, '');
  const gradId = `lp-crest-${uid}`;
  const pulseGradId = `lp-wave-${uid}`;

  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      <div
        className={`${iconBoxClass} relative flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(6,78,59,0.25)] ring-1 ring-white/25 overflow-hidden`}
        style={{
          background: 'linear-gradient(135deg, #064E3B 0%, #14532D 55%, #15803D 100%)',
        }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 36 36" fill="none" className={svgSizeClass}>
          <defs>
            <linearGradient id={gradId} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
              <stop offset="100%" stopColor="#BBF7D0" stopOpacity="0.92" />
            </linearGradient>
            <linearGradient id={pulseGradId} x1="6" y1="18" x2="30" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F9A8D4" />
              <stop offset="50%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#86EFAC" />
            </linearGradient>
          </defs>
          {/* Hexagonal medical shield outline */}
          <path
            d="M18 3.5L30.5 10.6V25.4L18 32.5L5.5 25.4V10.6L18 3.5Z"
            stroke={`url(#${gradId})`}
            strokeWidth="2.1"
            strokeLinejoin="round"
            fill="rgba(255,255,255,0.06)"
          />
          {/* Subtle top medical cross notch */}
          <path
            d="M18 8.2V12.2M16 10.2H20"
            stroke="#86EFAC"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          {/* Continuous clinical ECG heartbeat line */}
          <path
            d="M7.5 19.2H12.4L14.7 13.4L17.8 24.4L20.8 16.3L22.7 19.2H28.5"
            stroke={`url(#${pulseGradId})`}
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span
          className={`${titleClass} font-bold tracking-tight whitespace-nowrap ${
            inverted ? 'text-white' : 'text-[#064E3B] dark:text-[#ECFDF5]'
          }`}
        >
          Life<span className={inverted ? 'text-[#86EFAC]' : 'text-[#15803D] dark:text-[#4ADE80]'}>Pulse</span>
        </span>
        {showTagline && (
          <span
            className={`mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] whitespace-nowrap ${
              inverted ? 'text-[#DCFCE7]' : 'text-[#3F6251] dark:text-[#86EFAC]'
            }`}
          >
            {tagline}
          </span>
        )}
      </div>
    </div>
  );
};

export default LifePulseLogo;
