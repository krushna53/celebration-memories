import styles from "./phulkari-v2.module.css";

/** A six-petal phulkari flower: magenta petals, a marigold heart. */
export function Medallion({ className }: { className?: string }) {
  return (
    <svg className={`${styles.medallion} ${className ?? ""}`} viewBox="0 0 40 40" aria-hidden="true">
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
        <ellipse key={angle} cx="20" cy="9.5" rx="4.2" ry="8" transform={`rotate(${angle} 20 20)`} fill="currentColor" />
      ))}
      <circle cx="20" cy="20" r="7" fill="#f2b705" />
      <circle cx="20" cy="20" r="3.4" fill="#ef7d1a" />
    </svg>
  );
}

/** A gold flourish that runs out from a small flower, for either side of a title. */
export function Ornament({ className }: { className?: string }) {
  return (
    <svg className={`${styles.ornament} ${className ?? ""}`} viewBox="0 0 160 24" aria-hidden="true">
      <path d="M4 12H86" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M86 12c8-9 20-9 26 0-6 9-18 9-26 0z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M40 12c4-5 10-5 13 0M40 12c4 5 10 5 13 0" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M60 12l4-3 4 3-4 3z" fill="currentColor" />
      <g transform="translate(136 12)">
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <ellipse key={angle} cx="0" cy="-6" rx="3" ry="6" transform={`rotate(${angle})`} fill="#c2185b" />
        ))}
        <circle r="3.6" fill="currentColor" />
      </g>
    </svg>
  );
}
