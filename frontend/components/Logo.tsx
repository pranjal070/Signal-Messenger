/** Original speech-bubble mark in Signal's blue (a stylised stand-in, not the official artwork). */
export function Logo({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-label="Signal">
      <circle cx="24" cy="24" r="24" fill="#3A76F0" />
      <path d="M24 11c-7.7 0-14 5.2-14 11.6 0 3.2 1.6 6.1 4.1 8.2-.2 1.9-1 3.6-2.4 5 2.6-.1 4.8-1 6.4-2.3 1.9.7 3.9 1 5.9 1 7.7 0 14-5.2 14-11.9S31.700 11 24 11Z" fill="#fff" />
    </svg>
  );
}
