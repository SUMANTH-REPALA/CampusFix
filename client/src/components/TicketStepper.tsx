import type { RequestState } from "@campusfix/shared";
import { CheckCircleIcon, ClockIcon, ShieldAlertIcon } from "./Icons";

interface TicketStepperProps {
  state: RequestState;
}

export function TicketStepper({ state }: TicketStepperProps) {
  const stage2Active =
    state === "needs_clarification" || state === "needs_human_review";
  const stage2Done =
    state === "assigned" ||
    state === "in_progress" ||
    state === "resolved" ||
    state === "closed" ||
    state === "reopened";
  const stage3Active =
    state === "assigned" || state === "in_progress" || state === "reopened";
  const stage3Done = state === "resolved" || state === "closed";
  const stage4Active = state === "resolved";
  const stage4Done = state === "closed";

  const steps = [
    {
      label: "Submitted",
      status: "done" as const,
      sub: "Ticket logged",
    },
    {
      label:
        state === "needs_clarification"
          ? "Clarification"
          : state === "needs_human_review"
            ? "Human Review"
            : "Triaged",
      status: stage2Done
        ? ("done" as const)
        : stage2Active
          ? ("attention" as const)
          : ("pending" as const),
      sub:
        state === "needs_human_review"
          ? "Awaiting reviewer"
          : state === "needs_clarification"
            ? "Need room/details"
            : stage2Done
              ? "Policy verified"
              : "Evaluating",
    },
    {
      label:
        state === "reopened"
          ? "Reopened"
          : state === "in_progress"
            ? "In Progress"
            : "In Queue",
      status: stage3Done
        ? ("done" as const)
        : stage3Active
          ? ("active" as const)
          : ("pending" as const),
      sub:
        state === "in_progress"
          ? "Work underway"
          : state === "assigned"
            ? "Queued for tech"
            : state === "reopened"
              ? "Follow-up needed"
              : stage3Done
                ? "Work recorded"
                : "Waiting triage",
    },
    {
      label: state === "closed" ? "Closed" : "Resolved",
      status: stage4Done
        ? ("done" as const)
        : stage4Active
          ? ("active" as const)
          : ("pending" as const),
      sub: stage4Done
        ? "Confirmed closed"
        : stage4Active
          ? "Confirm or reopen"
          : "Pending fix",
    },
  ];

  return (
    <nav aria-label="Ticket progress">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {steps.map((step, idx) => {
          const ringClass =
            step.status === "done"
              ? "border-[var(--cf-success-border)] bg-[var(--cf-success-bg)]/60 text-[var(--cf-success-text)]"
              : step.status === "attention"
                ? "border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)]/70 text-[var(--cf-danger-text)]"
                : step.status === "active"
                  ? "border-[var(--cf-info-border)] bg-[var(--cf-info-bg)]/80 text-[var(--cf-info-text)]"
                  : "border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/50 text-[var(--cf-text-muted)]";

          return (
            <li
              key={step.label}
              className={`rounded-[var(--cf-radius-md)] border px-3 py-2 text-xs ${ringClass}`}
            >
              <div className="flex items-center gap-1.5 font-semibold">
                {step.status === "done" ? (
                  <CheckCircleIcon className="h-3.5 w-3.5 shrink-0" />
                ) : step.status === "attention" ? (
                  <ShieldAlertIcon className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ClockIcon className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {idx + 1}. {step.label}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] opacity-85">{step.sub}</p>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
