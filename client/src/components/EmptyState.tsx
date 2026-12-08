import type { ReactNode } from "react";
import { InboxIcon } from "./Icons";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="cf-glass-subtle flex flex-col items-center justify-center rounded-[var(--cf-radius-lg)] border-dashed px-5 py-8 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/80 bg-white/80 text-[var(--cf-text-muted)] shadow-xs">
        <InboxIcon className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-[var(--cf-text-primary)]">
        {title}
      </h3>
      {description && (
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--cf-text-muted)]">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="cf-glass space-y-3 rounded-[var(--cf-radius-lg)] p-5"
    >
      <div className="h-4 w-1/3 animate-pulse rounded bg-slate-200/80" />
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-14 w-full animate-pulse rounded-[var(--cf-radius-md)] bg-white/60"
        />
      ))}
    </div>
  );
}
