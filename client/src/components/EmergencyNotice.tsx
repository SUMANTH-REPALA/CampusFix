import { ShieldAlertIcon } from "./Icons";

export function EmergencyNotice({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <div
      role="alert"
      className={`rounded-[var(--cf-radius-lg)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] text-[var(--cf-danger-text)] ${
        compact ? "p-3 text-xs" : "p-4 text-sm"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cf-danger-solid)]" />
        <div>
          <p className="font-semibold">Life-Safety Escalation Notice</p>
          <p className="mt-1 leading-relaxed opacity-95">
            Reports mentioning fire, smoke, gas leaks, sparking electrical
            equipment, or severe flooding are held for mandatory human review.
            Never wait on ticket software during an active hazard: contact campus
            security or emergency dispatch immediately.
          </p>
        </div>
      </div>
    </div>
  );
}
