export function AbrazLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="8" className="fill-sky-700 dark:fill-sky-600" />
        <path d="M16 7L22 25H18.8L16 15.8L13.2 25H10L16 7Z" fill="white" />
        <path d="M11.5 18.8H20.5" stroke="white" strokeWidth="1.9" strokeLinecap="round" />
        <circle cx="16" cy="7" r="1.8" fill="#bae6fd" />
      </svg>
      {!compact && (
        <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          ABRAZ
        </span>
      )}
    </div>
  );
}
