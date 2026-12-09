/** KalipScout logo: a satellite with a cratered body and two slatted solar panels. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size * 2} height={size} viewBox="0 0 120 60" aria-hidden="true" className="logo">
      <defs>
        <mask id="kalip-holes">
          <rect width="120" height="60" fill="#fff" />
          <circle cx="56" cy="23" r="5" fill="#000" />
          <circle cx="68.5" cy="23" r="3" fill="#000" />
          <circle cx="58" cy="37" r="4" fill="#000" />
          <circle cx="69" cy="36" r="2.4" fill="#000" />
        </mask>
      </defs>
      <g transform="rotate(-9 60 30)" fill="currentColor">
        {[8, 18.5, 29, 39.5].map((x) => <rect key={x} x={x} y="21" width="8" height="19" rx="1" />)}
        <circle cx="62" cy="30" r="16" mask="url(#kalip-holes)" />
        {[81, 91.5, 102].map((x) => <rect key={x} x={x} y="20" width="8" height="21" rx="1" />)}
      </g>
    </svg>
  );
}
