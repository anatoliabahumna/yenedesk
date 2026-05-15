export function GridOverlay() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
      {/* Fine geometric grid */}
      <svg className="absolute inset-0 h-full w-full" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="grid-sm" width="44" height="44" patternUnits="userSpaceOnUse">
            <path
              d="M 44 0 L 0 0 0 44"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.5"
              className="text-border/[0.07]"
            />
          </pattern>
          <pattern id="grid-lg" width="220" height="220" patternUnits="userSpaceOnUse">
            <rect width="220" height="220" fill="url(#grid-sm)" />
            <path
              d="M 220 0 L 0 0 0 220"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.5"
              className="text-border/[0.12]"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid-lg)" />
      </svg>

      {/* Accent radial veil — top left */}
      <div
        className="absolute -left-32 -top-32 h-[600px] w-[600px] rounded-full animate-glow-pulse"
        style={{
          background: 'radial-gradient(circle, hsl(var(--accent-glow) / 0.06) 0%, transparent 70%)',
        }}
      />

      {/* Cool veil — bottom right */}
      <div
        className="absolute -bottom-48 -right-48 h-[500px] w-[500px] rounded-full"
        style={{
          background: 'radial-gradient(circle, hsl(var(--accent-glow) / 0.03) 0%, transparent 70%)',
        }}
      />
    </div>
  )
}
