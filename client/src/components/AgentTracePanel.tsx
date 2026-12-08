import type { RequestDetailResponse } from "@campusfix/shared";
import {
  formatStateLabel,
  formatSummaryChips,
  formatTimestamp,
} from "../lib/formatters";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  ShieldAlertIcon,
  WrenchIcon,
} from "./Icons";
import { CardSkeleton } from "./EmptyState";

interface AgentTracePanelProps {
  detail: RequestDetailResponse | null;
  loading?: boolean;
  error?: string | null;
}

export function AgentTracePanel({
  detail,
  loading = false,
  error = null,
}: AgentTracePanelProps) {
  if (loading) {
    return <CardSkeleton rows={3} />;
  }

  if (error) {
    return (
      <section
        role="alert"
        className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] p-4 text-sm text-[var(--cf-danger-text)]"
      >
        {error}
      </section>
    );
  }

  if (!detail) {
    return null;
  }

  const latestExec = detail.executions[0] ?? null;
  const isWaitingHuman = detail.request.state === "needs_human_review";

  return (
    <section
      aria-label="Agent execution and audit trail"
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <WrenchIcon className="h-4 w-4 shrink-0 text-[var(--cf-brand-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--cf-text-primary)]">
            Agent Execution Plan &amp; Audit Trace
          </h3>
        </div>
        {latestExec && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
              latestExec.usedFallback
                ? "border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)] text-[var(--cf-warning-text)]"
                : latestExec.executionStatus === "completed"
                  ? "border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] text-[var(--cf-success-text)]"
                  : "border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] text-[var(--cf-text-secondary)]"
            }`}
          >
            {latestExec.usedFallback ? (
              <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircleIcon className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>
              {latestExec.usedFallback
                ? "Deterministic Fallback Used"
                : `${latestExec.executionStatus} (${latestExec.modelId ?? "policy"})`}
            </span>
          </span>
        )}
      </div>

      {latestExec ? (
        <div className="space-y-3">
          {latestExec.errorSummary && (
            <div className="flex items-start gap-2 rounded-[var(--cf-radius-md)] border border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)] px-3 py-2 text-xs text-[var(--cf-warning-text)]">
              <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>Fallback reason: {latestExec.errorSummary}</span>
            </div>
          )}

          <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
                Bounded Plan
              </p>
              <span className="font-mono text-[11px] text-[var(--cf-text-muted)]">
                {latestExec.graphName}
              </span>
            </div>

            <ol className="mt-3 space-y-2">
              {latestExec.planSteps.map((step, idx) => {
                const isLastStep = idx === latestExec.planSteps.length - 1;
                const matchingTrace = detail.toolTraces[idx];
                const stepHeld = isLastStep && isWaitingHuman;
                const stepFallback = matchingTrace?.status === "fallback";

                return (
                  <li key={idx} className="flex items-start gap-2.5 text-xs">
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-semibold ${
                        stepHeld
                          ? "border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] text-[var(--cf-danger-text)]"
                          : stepFallback
                            ? "border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)] text-[var(--cf-warning-text)]"
                            : "border-[var(--cf-success-border)] bg-[var(--cf-success-bg)] text-[var(--cf-success-text)]"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-[var(--cf-text-primary)]">
                        {step}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--cf-text-muted)]">
                        {stepHeld
                          ? "Pending authorized staff/admin review"
                          : stepFallback
                            ? "Completed using deterministic policy fallback"
                            : "Executed and persisted"}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      ) : (
        <p className="text-xs text-[var(--cf-text-muted)]">
          No workflow execution recorded for this ticket yet.
        </p>
      )}

      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
          Executed Tool Calls ({detail.toolTraces.length})
        </p>
        {detail.toolTraces.length === 0 ? (
          <p className="mt-1.5 text-xs text-[var(--cf-text-muted)]">
            No tool executions recorded yet.
          </p>
        ) : (
          <ul className="mt-2 space-y-2.5">
            {detail.toolTraces.map((trace) => {
              const inputChips = formatSummaryChips(trace.sanitizedInputSummary);
              const observedChips = formatSummaryChips(
                trace.observedResultSummary
              );

              return (
                <li
                  key={trace.id}
                  className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[var(--cf-text-primary)]">
                        #{trace.stepIndex + 1} {trace.toolName}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          trace.status === "fallback"
                            ? "bg-[var(--cf-warning-bg)] text-[var(--cf-warning-text)]"
                            : trace.status === "error"
                              ? "bg-[var(--cf-danger-bg)] text-[var(--cf-danger-text)]"
                              : "bg-[var(--cf-success-bg)] text-[var(--cf-success-text)]"
                        }`}
                      >
                        {trace.status}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--cf-text-muted)] tabular-nums">
                      <ClockIcon className="h-3 w-3" />
                      {trace.durationMs}ms
                    </span>
                  </div>

                  <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                    <div className="rounded-[var(--cf-radius-sm)] bg-[var(--cf-bg-subtle)] p-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--cf-text-muted)]">
                        Input Summary
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {inputChips.length === 0 ? (
                          <span className="text-[11px] text-[var(--cf-text-muted)]">
                            Ticket intake fields validated
                          </span>
                        ) : (
                          inputChips.map((chip) => (
                            <span
                              key={chip.key}
                              className="inline-flex items-center gap-1 rounded border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--cf-text-secondary)]"
                            >
                              <span className="text-[var(--cf-text-muted)]">
                                {chip.key}:
                              </span>
                              <span className="font-medium text-[var(--cf-text-primary)]">
                                {chip.value}
                              </span>
                            </span>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="rounded-[var(--cf-radius-sm)] bg-[var(--cf-bg-subtle)] p-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--cf-text-muted)]">
                        Observed Result
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {observedChips.map((chip) => (
                          <span
                            key={chip.key}
                            className="inline-flex items-center gap-1 rounded border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--cf-text-secondary)]"
                          >
                            <span className="text-[var(--cf-text-muted)]">
                              {chip.key}:
                            </span>
                            <span className="font-medium text-[var(--cf-text-primary)]">
                              {chip.value}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <details className="mt-2">
                    <summary className="cursor-pointer text-[11px] font-medium text-[var(--cf-text-muted)] hover:text-[var(--cf-text-primary)]">
                      Inspect raw sanitized JSON
                    </summary>
                    <pre className="mt-1.5 overflow-x-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100">
                      {JSON.stringify(
                        {
                          input: trace.sanitizedInputSummary,
                          observed: trace.observedResultSummary,
                        },
                        null,
                        2
                      )}
                    </pre>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
          Append-Only State Audit Trail ({detail.auditEvents.length})
        </p>
        {detail.auditEvents.length === 0 ? (
          <p className="mt-1.5 text-xs text-[var(--cf-text-muted)]">
            No audit events recorded.
          </p>
        ) : (
          <ol className="mt-2 space-y-2 border-l-2 border-[var(--cf-border-default)] pl-3.5">
            {detail.auditEvents.map((ev) => (
              <li
                key={ev.id}
                className="relative rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] px-3 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--cf-text-primary)]">
                    {ev.toState === "needs_human_review" && (
                      <ShieldAlertIcon className="h-3.5 w-3.5 text-[var(--cf-danger-solid)]" />
                    )}
                    <span>
                      {ev.fromState ? `${formatStateLabel(ev.fromState)} → ` : ""}
                      {formatStateLabel(ev.toState)}
                    </span>
                  </span>
                  <span className="text-[11px] text-[var(--cf-text-muted)]">
                    <span className="rounded bg-[var(--cf-bg-subtle)] px-1.5 py-0.5 font-mono uppercase">
                      {ev.actorRole}
                    </span>{" "}
                    · {formatTimestamp(ev.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-[var(--cf-text-secondary)]">
                  {ev.reason}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
