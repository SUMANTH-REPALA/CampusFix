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
    <div className="flex flex-col items-center justify-center rounded-[var(--cf-radius-lg)] border border-dashed border-[var(--cf-border-strong)] bg-[var(--cf-bg-subtle)]/60 px-5 py-8 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] text-[var(--cf-text-muted)]">
        <InboxIcon className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-[var(--cf-text-primary)]">
        {title}
      </h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--cf-text-muted)]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="space-y-3 rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5"
    >
      <div className="h-4 w-1/3 animate-pulse rounded bg-[var(--cf-bg-muted)]" />
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-14 w-full animate-pulse rounded-[var(--cf-radius-md)] bg-[var(--cf-bg-subtle)]"
        />
      ))}
    </div>
  );
}
