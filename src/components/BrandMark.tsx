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
        <linearGradient id="jq-bg" x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#8EC556" />
          <stop offset="1" stop-color="#629338" />
        </linearGradient>
      </defs>
      {/* Crisp modern rounded-square green tournament badge */}
      <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#jq-bg)" />
      <rect x="4" y="4" width="56" height="56" rx="16" stroke="#A6D972" stroke-width="1.5" stroke-opacity="0.55" />
      {/* Subtle 3D bottom lip inside icon */}
      <path d="M12 56.5 H52" stroke="#456B24" stroke-width="2.5" stroke-linecap="round" opacity="0.4" />
      {/* Iconic rounded white Pawn silhouette */}
      <path
        d="M32 13 C26.6 13 22.8 16.8 22.8 21.8 C22.8 25.2 24.8 28 27.6 29.2 C25.2 30.2 23.8 31.8 23.8 33.8 C23.8 35.4 24.8 36.8 26.2 37.5 C24.2 41.8 20.6 45 18.6 48.2 C17.6 49.8 18.6 52 21 52 H43 C45.4 52 46.4 49.8 45.4 48.2 C43.4 45 39.8 41.8 37.8 37.5 C39.2 36.8 40.2 35.4 40.2 33.8 C40.2 31.8 38.8 30.2 36.4 29.2 C39.2 28 41.2 25.2 41.2 21.8 C41.2 16.8 37.4 13 32 13 Z"
        fill="#FFFFFF"
        stroke="#2E4A18"
        stroke-width="2.4"
        stroke-linejoin="round"
      />
      <path
        d="M35.5 14.8 C38.8 16.5 40 19.6 39.8 22.4 C39.5 25.4 37.6 27.8 35 28.8 C37.2 29.9 38.4 31.6 38.4 33.6 C38.4 35.2 37.4 36.4 36 37.1 C38 41.6 41.6 45 43.8 48.3 C44.5 49.4 44 50.6 42.5 50.8 H33 C36.2 48.8 37.4 46.2 36.2 42.8 C34.8 39 34.4 34.8 35.2 30 C37.2 25.2 37.2 19.5 35.5 14.8 Z"
        fill="#DCE6D0"
        opacity="0.72"
      />
    </svg>
  );
}
