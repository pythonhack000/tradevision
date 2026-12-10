interface LogoProps {
  className?: string;
}

/** The mark: a "T" whose crossbar is the board and whose stem is a candle. */
export function LogoMark({ className = 'h-6 w-6' }: LogoProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M4 4h24v5H4zM14.5 9h3v19h-3z" fill="currentColor" />
      <path d="M12 12h8v12h-8z" fill="var(--tb-accent)" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex flex-shrink-0 items-center gap-2 text-[var(--text-primary)]">
      <LogoMark className="h-6 w-6" />
      <span className="hidden text-[17px] font-semibold tracking-tight sm:inline">TradeBoard</span>
      <span className="sr-only sm:hidden">TradeBoard</span>
    </span>
  );
}
