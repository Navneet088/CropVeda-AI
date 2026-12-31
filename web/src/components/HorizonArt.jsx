// Layered soil-horizon bands used as the quiet signature motif across the app.

export function HorizonArt({ className = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 600 180"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M0 40C86 18 168 62 276 42S468 14 600 40V180H0Z" fill="#6f8f55" opacity="0.55" />
      <path d="M0 78C104 54 196 100 318 78S500 54 600 82V180H0Z" fill="#c99a3e" opacity="0.55" />
      <path d="M0 112C98 90 188 132 300 114S510 94 600 118V180H0Z" fill="#b0522a" opacity="0.68" />
      <path d="M0 148C120 130 220 162 340 146S520 132 600 152V180H0Z" fill="#f0e2c8" opacity="0.24" />
      <path
        d="M0 40C86 18 168 62 276 42S468 14 600 40"
        fill="none"
        stroke="#fbf7ec"
        strokeOpacity="0.22"
        strokeWidth="1.2"
      />
      <path
        d="M0 78C104 54 196 100 318 78S500 54 600 82"
        fill="none"
        stroke="#fbf7ec"
        strokeOpacity="0.18"
        strokeWidth="1.2"
      />
    </svg>
  );
}
