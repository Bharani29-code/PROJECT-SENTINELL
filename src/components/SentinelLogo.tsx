export function SentinelLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-neutral-800 dark:border-neutral-700 bg-[#080808] text-white dark:bg-white dark:text-[#080808]">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2L4 5.5v6.2c0 5.1 3.4 9.6 8 10.8 4.6-1.2 8-5.7 8-10.8V5.5L12 2z" />
          <circle cx="12" cy="11.5" r="2.5" />
          <path d="M12 6.5v2.5" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="text-xs font-bold tracking-[0.18em] text-neutral-950 dark:text-white uppercase">
            PROJECT SENTINEL
          </div>
          <div className="text-[10px] font-medium tracking-wider text-neutral-500 dark:text-[#A3A3A3] uppercase">
            Autonomous Ops
          </div>
        </div>
      )}
    </div>
  );
}
