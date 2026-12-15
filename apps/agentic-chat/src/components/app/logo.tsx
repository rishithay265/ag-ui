import { cn } from "@/lib/utils";

/** The app's mark: three message lines on a rounded square. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-6 shrink-0", className)} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path
        d="M9 11h10M9 16h14M9 21h7"
        className="stroke-primary-foreground"
        strokeWidth="2.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
