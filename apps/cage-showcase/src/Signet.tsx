import paths from "./signet-paths.json";

/**
 * The cismet signet, from the same vector paths the website draws it with
 * (web-main-website `src/lib/signet-paths.json`, `Signet.astro`). The greys
 * follow --signet-hi / --signet-lo; both themes set the original #333 / #666,
 * as the website's palette "dark" does. The orange C gets the glow.
 */

const fills: Record<string, string> = {
  "#333333": "var(--signet-hi, #e8e8e8)",
  "#666666": "var(--signet-lo, #8c8c8c)",
  "#fa8f10": "#fa8f10",
};

type SignetPath = { d: string; fill: string; evenodd: boolean };

export function Signet({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="13.906 0 458.371 88.801"
      role="img"
      aria-label="cismet"
      overflow="visible"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <filter id="signet-glow" x="-150%" y="-150%" width="400%" height="400%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="28" result="b" />
          <feComponentTransfer in="b" result="bf">
            <feFuncA type="linear" slope="0.45" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode in="bf" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {(paths as SignetPath[]).map((p, i) => (
        <path
          key={i}
          d={p.d}
          style={{ fill: fills[p.fill] }}
          fillRule={p.evenodd ? "evenodd" : undefined}
          filter={p.fill === "#fa8f10" ? "url(#signet-glow)" : undefined}
        />
      ))}
    </svg>
  );
}
