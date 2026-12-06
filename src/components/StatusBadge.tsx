export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();

  let dotClass = 'bg-neutral-400';
  let pillClass =
    'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-900';

  if (['healthy', 'recovered', 'resolved', 'completed', 'approved', 'ok'].includes(normalized)) {
    dotClass = 'bg-[#16A34A]';
    pillClass =
      'border-green-600/25 text-green-700 dark:text-green-400 bg-green-500/10';
  } else if (
    ['warning', 'investigating', 'awaiting approval', 'pending', 'executing', 'warn'].includes(normalized)
  ) {
    dotClass = 'bg-[#D97706]';
    pillClass =
      'border-amber-600/25 text-amber-700 dark:text-amber-400 bg-amber-500/10';
  } else if (['critical', 'failed', 'rejected', 'error', 'p1'].includes(normalized)) {
    dotClass = 'bg-[#DC2626]';
    pillClass =
      'border-red-600/25 text-red-700 dark:text-red-400 bg-red-500/10';
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${pillClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
      {status}
    </span>
  );
}
