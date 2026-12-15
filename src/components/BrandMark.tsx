import { createUniqueId } from 'solid-js';

export function BrandMark(props: { size?: number }) {
  const uid = createUniqueId();
  const size = () => props.size ?? 44;
  const bgId = `bm-bg-${uid}`;
  const goldId = `bm-gold-${uid}`;
  const rimId = `bm-rim-${uid}`;

  return (
    <svg
      width={size()}
      height={size()}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ 'flex-shrink': '0' }}
    >
      <defs>
        <linearGradient id={bgId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#1A2029" />
          <stop offset="100%" stop-color="#0B0E11" />
        </linearGradient>
        <linearGradient id={goldId} x1="18" y1="12" x2="46" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FCE694" />
          <stop offset="48%" stop-color="#F0B90B" />
          <stop offset="100%" stop-color="#C68E08" />
        </linearGradient>
        <linearGradient id={rimId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#F0B90B" stop-opacity="0.72" />
          <stop offset="100%" stop-color="#F0B90B" stop-opacity="0.22" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="14" fill={`url(#${bgId})`} />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="13.25"
        stroke={`url(#${rimId})`}
        stroke-width="1.5"
      />
      <path
        d="M24.5 11.5L30.5 14.8C39.2 16 45 23.5 45 34.8V43.8H21.5C22.8 38.8 27.6 34.6 29.8 29.4C27 31.2 23.8 32.2 20 32.4C17.6 32.5 16.2 30.8 16.8 28.4C17.8 24.4 21 20.2 25 17.6L24.5 11.5Z"
        fill={`url(#${goldId})`}
        stroke="#0B0E11"
        stroke-width="1.4"
        stroke-linejoin="round"
      />
      <path
        d="M32.5 18.2C37.8 20.4 41.2 26.2 41.2 34.6V40.8"
        stroke="#FFF4C2"
        stroke-opacity="0.55"
        stroke-width="1.5"
        stroke-linecap="round"
      />
      <path d="M22.2 23.2L26.2 21.8L24.6 24.4Z" fill="#0B0E11" />
      <path d="M18.4 29.1L20.5 28.1L20 29.8Z" fill="#0B0E11" />
      <path d="M19.2 45.2H45.2L46.6 48.2H17.8L19.2 45.2Z" fill={`url(#${goldId})`} />
      <rect x="16" y="49.8" width="32" height="3.6" rx="1.6" fill={`url(#${goldId})`} />
    </svg>
  );
}
