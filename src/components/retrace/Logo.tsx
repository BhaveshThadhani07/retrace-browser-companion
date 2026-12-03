export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
        <rect width="32" height="32" rx="8" className="fill-brand" />
        <path d="M11 10 6 15l5 5" fill="none" className="stroke-panel-foreground" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M7 15h11a7 7 0 0 1 0 14h-3" fill="none" className="stroke-panel-foreground" strokeWidth="3" strokeLinecap="round" />
      </svg>
      Retrace
    </span>
  );
}
