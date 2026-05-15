export function OrbitalRing({ className = '' }) {
  return (
    <div
      className={`pointer-events-none absolute ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 400 400"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full animate-orbital"
      >
        {/* Outer dashed ring */}
        <circle
          cx="200"
          cy="200"
          r="190"
          stroke="currentColor"
          strokeWidth="0.5"
          strokeDasharray="8 16"
          className="text-[hsl(var(--accent-cyan)/0.15)]"
        />
        {/* Middle ring */}
        <circle
          cx="200"
          cy="200"
          r="150"
          stroke="currentColor"
          strokeWidth="0.5"
          strokeDasharray="4 24"
          className="text-[hsl(var(--accent-cyan)/0.1)]"
        />
        {/* Inner subtle ring */}
        <circle
          cx="200"
          cy="200"
          r="100"
          stroke="currentColor"
          strokeWidth="0.3"
          strokeDasharray="2 20"
          className="text-[hsl(var(--accent-cyan)/0.08)]"
        />
        {/* Accent arc segment */}
        <path
          d="M 200 10 A 190 190 0 0 1 380 140"
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          className="text-[hsl(var(--accent-cyan)/0.25)]"
        />
        {/* Small node dots */}
        <circle cx="200" cy="10" r="2" className="fill-[hsl(var(--accent-cyan)/0.3)]" />
        <circle cx="380" cy="140" r="2" className="fill-[hsl(var(--accent-cyan)/0.2)]" />
        <circle cx="50" cy="280" r="1.5" className="fill-[hsl(var(--accent-cyan)/0.15)]" />
      </svg>
    </div>
  )
}
