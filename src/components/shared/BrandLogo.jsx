/**
 * Animated Chronic Tracker brand mark.
 * Combines a clinical shield-heart emblem with a continuously tracing ECG pulse wave.
 */
export default function BrandLogo({ size = 'md', showText = true, light = false }) {
  const dims =
    size === 'xl'
      ? 'w-18 h-18'
      : size === 'lg'
      ? 'w-14 h-14'
      : size === 'sm'
      ? 'w-9 h-9'
      : 'w-11 h-11';

  return (
    <div className="inline-flex items-center gap-3 select-none">
      <div className={`relative ${dims} shrink-0`}>
        <svg viewBox="0 0 48 48" className="w-full h-full drop-shadow-md" aria-hidden="true">
          <defs>
            <linearGradient id="ctLogoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0f2942" />
              <stop offset="55%" stopColor="#0f4c5c" />
              <stop offset="100%" stopColor="#0d9488" />
            </linearGradient>
          </defs>

          {/* Outer rounded clinical badge */}
          <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#ctLogoGrad)" />

          {/* Subtle heart silhouette */}
          <path
            d="M24 37.5C24 37.5 11.5 29.8 11.5 19.8C11.5 15.6 14.8 12.5 18.8 12.5C21.2 12.5 23.1 13.7 24 15.3C24.9 13.7 26.8 12.5 29.2 12.5C33.2 12.5 36.5 15.6 36.5 19.8C36.5 29.8 24 37.5 24 37.5Z"
            fill="rgba(255,255,255,0.12)"
            stroke="rgba(255,255,255,0.4)"
            strokeWidth="1.5"
          />

          {/* Static faint ECG guide */}
          <path
            d="M9 24.5 H16.5 L19.2 18.5 L22.5 30.5 L26 15.5 L29.2 26.5 L31.5 24.5 H39"
            fill="none"
            stroke="rgba(255,255,255,0.25)"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Animated glowing ECG pulse trace */}
          <path
            d="M9 24.5 H16.5 L19.2 18.5 L22.5 30.5 L26 15.5 L29.2 26.5 L31.5 24.5 H39"
            fill="none"
            stroke="#5eead4"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="ct-ecg-trace"
          />
        </svg>

        {/* Live care status pulse indicator */}
        <span className="absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-400 border-2 border-white" />
        </span>
      </div>

      {showText && (
        <div className="text-left">
          <div
            className={`text-base font-extrabold leading-tight tracking-tight ct-heading ${
              light ? 'text-white' : 'text-slate-900'
            }`}
          >
            Chronic Tracker
          </div>
          <div className={`text-[11px] ${light ? 'text-slate-300' : 'text-slate-500'}`}>
            ICMR-Aligned Chronic Care Platform
          </div>
        </div>
      )}
    </div>
  );
}
