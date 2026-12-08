export function EmergencyNotice({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <div
      role="alert"
      className={`rounded-xl border border-rose-300 bg-rose-50 text-rose-950 ${
        compact ? "p-3 text-xs" : "p-4 text-sm"
      }`}
    >
      <p className="font-semibold text-rose-900">
        Emergency / Life-Safety Escalation Guidance
      </p>
      <p className="mt-1 leading-relaxed text-rose-900">
        Life-safety hazards (fire, smoke, gas leak, sparking wiring, or severe
        flooding) are held for mandatory human review and must never rely on
        automated routing alone. Contact campus emergency dispatch or facilities
        safety immediately.
      </p>
    </div>
  );
}
