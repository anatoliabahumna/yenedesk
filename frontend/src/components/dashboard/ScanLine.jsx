export function ScanLine() {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-px animate-scan-down"
      aria-hidden="true"
    >
      <div
        className="h-px w-full"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, hsl(var(--accent-glow) / 0.25) 30%, hsl(var(--accent-glow) / 0.4) 50%, hsl(var(--accent-glow) / 0.25) 70%, transparent 100%)',
        }}
      />
      {/* Trailing glow */}
      <div
        className="h-8 w-full -translate-y-4"
        style={{
          background:
            'linear-gradient(180deg, hsl(var(--accent-glow) / 0.04) 0%, transparent 100%)',
        }}
      />
    </div>
  )
}
