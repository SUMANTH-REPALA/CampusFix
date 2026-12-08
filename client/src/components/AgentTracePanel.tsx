import type { RequestDetailResponse } from "@campusfix/shared";

interface AgentTracePanelProps {
  detail: RequestDetailResponse | null;
  loading?: boolean;
  error?: string | null;
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function AgentTracePanel({
  detail,
  loading = false,
  error = null,
}: AgentTracePanelProps) {
  if (loading) {
    return (
      <section
        aria-label="Agent workflow trace"
        className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600"
      >
        Loading agent execution plan and tool traces...
      </section>
    );
  }

  if (error) {
    return (
      <section
        role="alert"
        className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
      >
        {error}
      </section>
    );
  }

  if (!detail) {
    return null;
  }

  const latestExec = detail.executions[0] ?? null;

  return (
    <section
      aria-label="Agent execution and audit trail"
      className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          Agent Plan &amp; Tool Execution Trace
        </h3>
        {latestExec && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              latestExec.usedFallback
                ? "bg-amber-100 text-amber-900"
                : latestExec.executionStatus === "completed"
                  ? "bg-emerald-100 text-emerald-900"
                  : "bg-slate-200 text-slate-800"
            }`}
          >
            {latestExec.usedFallback
              ? "Deterministic Fallback Used"
              : `${latestExec.executionStatus} (${latestExec.modelId ?? "policy"})`}
          </span>
        )}
      </div>

      {latestExec ? (
        <div className="space-y-3">
          {latestExec.errorSummary && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Fallback notice: {latestExec.errorSummary}
            </p>
          )}
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Bounded Plan ({latestExec.graphName})
            </p>
            <ol className="mt-1.5 list-inside list-decimal space-y-1 text-xs text-slate-700">
              {latestExec.planSteps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          No LangGraph execution recorded for this request yet.
        </p>
      )}

      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
          Sanitized Tool Calls ({detail.toolTraces.length})
        </p>
        {detail.toolTraces.length === 0 ? (
          <p className="mt-1 text-xs text-slate-500">No tool traces recorded.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {detail.toolTraces.map((trace) => (
              <li
                key={trace.id}
                className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900">
                    #{trace.stepIndex + 1} {trace.toolName}
                  </span>
                  <span className="text-slate-500">
                    {trace.status} · {trace.durationMs}ms
                  </span>
                </div>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                  <div className="rounded bg-slate-50 p-2">
                    <span className="font-medium text-slate-600">Input: </span>
                    <code className="break-all text-[11px] text-slate-800">
                      {JSON.stringify(trace.sanitizedInputSummary)}
                    </code>
                  </div>
                  <div className="rounded bg-slate-50 p-2">
                    <span className="font-medium text-slate-600">
                      Observed:{" "}
                    </span>
                    <code className="break-all text-[11px] text-slate-800">
                      {JSON.stringify(trace.observedResultSummary)}
                    </code>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
          Append-Only State Audit Trail ({detail.auditEvents.length})
        </p>
        {detail.auditEvents.length === 0 ? (
          <p className="mt-1 text-xs text-slate-500">No audit events recorded.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {detail.auditEvents.map((ev) => (
              <li
                key={ev.id}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-slate-900">
                    {ev.fromState ? `${ev.fromState} → ` : "init → "}
                    <span className="font-mono">{ev.toState}</span>
                  </span>
                  <span className="text-slate-500">
                    by {ev.actorRole} · {formatTimestamp(ev.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-600">{ev.reason}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
