interface BrandMarkProps {
  size?: number;
  class?: string;
}

export function BrandMark(props: BrandMarkProps) {
  const size = () => props.size ?? 32;
  return (
    <svg
      width={size()}
      height={size()}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      class={props.class}
    >
      <defs>
        <linearGradient id="bm-bg" x1="10" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#222733" />
          <stop offset="0.52" stop-color="#14171F" />
          <stop offset="1" stop-color="#0B0D12" />
        </linearGradient>
        <linearGradient id="bm-gold" x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#F7E4A6" />
          <stop offset="0.48" stop-color="#D9B14C" />
          <stop offset="1" stop-color="#9A7222" />
        </linearGradient>
        <linearGradient id="bm-sheen" x1="18" y1="10" x2="46" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#FFF2C6" stop-opacity="0.96" />
          <stop offset="0.55" stop-color="#DFB958" />
          <stop offset="1" stop-color="#A87F2A" />
        </linearGradient>
      </defs>
      {/* Architectural chamfered obsidian medallion */}
      <path
        d="M32 3.5 L53.5 11.5 L57.5 32 C57.5 45.8 47.4 55.2 32 60.5 C16.6 55.2 6.5 45.8 6.5 32 L10.5 11.5 Z"
        fill="url(#bm-bg)"
        stroke="url(#bm-gold)"
        stroke-width="2.2"
        stroke-linejoin="round"
      />
      {/* Subtle inner brass hairline */}
      <path
        d="M32 7.5 L50 14.3 L53.4 31.8 C53.4 43.2 44.8 51.3 32 56.1 C19.2 51.3 10.6 43.2 10.6 31.8 L14 14.3 Z"
        stroke="#D9B14C"
        stroke-width="0.9"
        stroke-opacity="0.42"
        stroke-linejoin="round"
      />
      {/* Sculpted geometric Staunton Knight silhouette */}
      <path
        d="M21 47.5 L43 47.5 L41 42.8 L39.2 42.8 C41.6 37.8 42.6 32.5 42 26.8 C41.3 20.6 37.8 16.2 32.6 14.6 L33.1 10.9 L28.2 14.2 C26.6 14.1 25.1 14.4 23.8 15.1 L21.6 11.8 L20.8 17.5 C18.8 20.2 17.2 23.6 15.7 26.9 C14.9 28.6 15.4 30.8 17 31.6 C18.6 32.4 20.5 31.8 22.1 30.7 C25 28.8 27.9 27.1 30.6 25.7 C30.8 28.6 29.2 31.3 26.3 34.4 C22.9 38.1 21.8 40.7 22.2 42.8 L23 42.8 Z"
        fill="url(#bm-sheen)"
      />
      {/* Carved mane facets */}
      <path
        d="M34.5 18.8 C38 21.5 39.4 25.8 39.4 30.5 C39.4 34.6 38.5 38.5 36.8 41.6"
        stroke="#14171F"
        stroke-width="1.35"
        stroke-linecap="round"
        stroke-opacity="0.45"
      />
      {/* Crisp eye cutout */}
      <circle cx="26.5" cy="21.4" r="1.45" fill="#14171F" />
      {/* Subtle plinth rule */}
      <path
        d="M23 45.2 L41 45.2"
        stroke="#14171F"
        stroke-width="1.1"
        stroke-linecap="round"
        stroke-opacity="0.4"
      />
    </svg>
  );
}
