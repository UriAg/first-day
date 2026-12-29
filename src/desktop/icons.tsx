/**
 * Icons of the simulated desktop. They are original SVGs: no logos of real products or
 * distributions are used (the repo is public and everything is fictional).
 */

interface IconProps {
  size?: number;
}

export function TerminalIcon({ size = 48 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect x="4" y="6" width="40" height="36" rx="6" fill="#2b3340" />
      <rect x="4" y="6" width="40" height="8" rx="6" fill="#3b4555" />
      <rect x="4" y="11" width="40" height="3" fill="#3b4555" />
      <path
        d="M12 21l7 5-7 5"
        fill="none"
        stroke="#7fd1b9"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M22 33h12" stroke="#d6dde6" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function BrowserIcon({ size = 48 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="19" fill="#2f80d1" />
      <ellipse cx="24" cy="24" rx="8" ry="19" fill="none" stroke="#bfe0ff" strokeWidth="2.5" />
      <path d="M6 18h36M6 30h36" stroke="#bfe0ff" strokeWidth="2.5" />
      <circle cx="24" cy="24" r="19" fill="none" stroke="#1d5fa3" strokeWidth="2" />
      <path
        d="M33 6c6 2 10 7 11 12"
        fill="none"
        stroke="#f2b84b"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ChatIcon({ size = 48 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="M8 10h24a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5H18l-8 7v-7H8a5 5 0 0 1-5-5V15a5 5 0 0 1 5-5z"
        fill="#4f5bd5"
      />
      <path
        d="M40 18a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5h-1v6l-7-6H24a5 5 0 0 1-5-5v-1h13a7 7 0 0 0 7-7V18z"
        fill="#8c95f0"
      />
      <circle cx="13" cy="21" r="2.5" fill="#fff" />
      <circle cx="20" cy="21" r="2.5" fill="#fff" />
      <circle cx="27" cy="21" r="2.5" fill="#fff" />
    </svg>
  );
}

/** Primer Día: the course guide, outside the story. A notebook with a bookmark. */
export function GuideIcon({ size = 48 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect x="9" y="5" width="30" height="38" rx="4" fill="#f2b84b" />
      <rect x="9" y="5" width="7" height="38" rx="3" fill="#d9952a" />
      <path d="M30 5v14l-4-3-4 3V5z" fill="#c2410c" />
      <path
        d="M20 27h13M20 32h13M20 37h8"
        stroke="#7a4a0e"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Panel menu button: a generic logo, not any distribution's. */
export function MenuIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#5cc4a6" />
      <path
        d="M7 15.5c2-5 8-5 10-7M7 10c3 0 5 2 6 5.5"
        fill="none"
        stroke="#0f1d1a"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function NetworkIcon({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M1.5 6a9.5 9.5 0 0 1 13 0M4 8.7a6 6 0 0 1 8 0M6.4 11.2a2.6 2.6 0 0 1 3.2 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="8" cy="13.5" r="1.1" fill="currentColor" />
    </svg>
  );
}

export function VolumeIcon({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor" />
      <path
        d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.6a6 6 0 0 1 0 8.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Corners pointing out (enter fullscreen) or in (leave it). */
export function FullscreenIcon({ size = 16, exit = false }: IconProps & { exit?: boolean }) {
  const d = exit
    ? 'M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4'
    : 'M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4';
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A project's code: a page with its angle brackets. */
export function ProjectIcon({ size = 48 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M10 4h19l10 10v27a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" fill="#24435c" />
      <path d="M29 4l10 10H29z" fill="#5f8fb4" />
      <path
        d="M19 22l-6 6 6 6M27 22l6 6-6 6"
        fill="none"
        stroke="#8fe0c6"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The store's orders: a receipt with its total. */
export function OrdersIcon({ size = 48 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="M10 5l4.7 3L19.3 5l4.7 3 4.7-3 4.6 3L38 5v38l-4.7-3-4.6 3-4.7-3-4.7 3-4.6-3-4.7 3z"
        fill="#f4efe4"
      />
      <path d="M16 17h16M16 23h16" stroke="#b9ae97" strokeWidth="3" strokeLinecap="round" />
      <path d="M16 31h7" stroke="#e0803a" strokeWidth="4" strokeLinecap="round" />
      <path d="M29 31h3" stroke="#2f7d6d" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
