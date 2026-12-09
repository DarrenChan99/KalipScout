/** KalipScout logo: a satellite with a cratered body and two slatted solar panels. */
// Craters are cut with fill-rule evenodd rather than a <mask>: the logo appears twice (sidebar and phone bar),
// and a mask id inside a hidden copy stops the holes rendering in the visible one.
const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
export const LOGO_BODY = [ring(62, 30, 16), ring(56, 23, 5), ring(68.5, 23, 3), ring(58, 37, 4), ring(69, 36, 2.4)].join('');

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size * 2} height={size} viewBox="0 0 120 60" aria-hidden="true" className="logo">
      <g transform="rotate(-9 60 30)" fill="currentColor">
        {[8, 18.5, 29, 39.5].map((x) => <rect key={x} x={x} y="21" width="8" height="19" rx="1" />)}
        <path d={LOGO_BODY} fillRule="evenodd" />
        {[81, 91.5, 102].map((x) => <rect key={x} x={x} y="20" width="8" height="21" rx="1" />)}
      </g>
    </svg>
  );
}
