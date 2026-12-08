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
          <p className="font-semibold">Urgent Safety Guidance</p>
          <p className="mt-1 leading-relaxed opacity-95">
            For active fire, smoke, gas leaks, sparks, or flooding, contact
            campus emergency dispatch right away instead of waiting on a ticket.
          </p>
        </div>
      </div>
    </div>
  );
}
