interface CompensaMarkProps {
  className?: string;
}

export function CompensaMark({ className = "h-9 w-9" }: CompensaMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="compensa-mark-bg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#149187" />
          <stop offset="55%" stopColor="#0F766E" />
          <stop offset="100%" stopColor="#0B5550" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#compensa-mark-bg)" />
      <rect x="15" y="26" width="12" height="17" rx="3.5" fill="#CCFBF1" fillOpacity="0.85" />
      <rect x="37" y="14" width="12" height="29" rx="3.5" fill="#FFFFFF" />
      <rect x="12" y="46" width="40" height="3.5" rx="1.75" fill="#99F6E4" />
      <path d="M32 49.5L26.5 56H37.5L32 49.5Z" fill="#FBBF24" />
    </svg>
  );
}
