/**
 * Subtle eye line-art, dot grid and soft orbs shown behind the auth cards.
 * Purely decorative.
 */
export default function AuthBackdrop() {
  return (
    <svg
      className="auth-decor"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="smarteye-decor-line" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2b7bf0" />
          <stop offset="100%" stopColor="#0b3f96" />
        </linearGradient>
        <radialGradient id="smarteye-decor-orb" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#2b7bf0" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#2b7bf0" stopOpacity="0" />
        </radialGradient>
        <pattern id="smarteye-decor-dots" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="2.5" cy="2.5" r="1.7" fill="#1463d6" />
        </pattern>
      </defs>

      <circle cx="1230" cy="170" r="320" fill="url(#smarteye-decor-orb)" />
      <circle cx="150" cy="790" r="280" fill="url(#smarteye-decor-orb)" />

      <rect x="96" y="104" width="192" height="144" fill="url(#smarteye-decor-dots)" opacity="0.16" />
      <rect x="1196" y="710" width="144" height="120" fill="url(#smarteye-decor-dots)" opacity="0.12" />

      <g
        className="auth-decor__eye"
        fill="none"
        stroke="url(#smarteye-decor-line)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M968 450c94-182 360-182 464 0" opacity="0.45" />
        <path d="M968 450c94 182 360 182 464 0" opacity="0.45" />
        <path d="M1000 450c80-150 310-150 400 0-90 150-320 150-400 0Z" />
        <circle cx="1200" cy="450" r="92" />
        <circle cx="1200" cy="450" r="44" />
        <circle cx="1200" cy="450" r="12" fill="url(#smarteye-decor-line)" stroke="none" />
        <circle cx="1222" cy="420" r="9" opacity="0.7" />
      </g>
    </svg>
  )
}
