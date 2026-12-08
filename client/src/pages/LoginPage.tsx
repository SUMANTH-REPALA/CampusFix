import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LoginRequestSchema } from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import {
  CheckCircleIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldAlertIcon,
  SparklesIcon,
  UserCheckIcon,
} from "../components/Icons";

const DEMO_ACCOUNTS = [
  { role: "Requester", email: "requester@campusfix.demo" },
  { role: "Staff", email: "staff@campusfix.demo" },
  { role: "Admin", email: "admin@campusfix.demo" },
] as const;

const WORKFLOW_STEPS = [
  {
    step: "1",
    title: "Structured intake",
    desc: "Submits building, location, category hint, and issue notes into PostgreSQL.",
  },
  {
    step: "2",
    title: "Schema-validated AI triage",
    desc: "Classifies urgency and hazards with deterministic fallback if AI is unavailable.",
  },
  {
    step: "3",
    title: "Policy & SLA check",
    desc: "Matches active category rules, minimum confidence floors, and target SLA hours.",
  },
  {
    step: "4",
    title: "Human approval gate",
    desc: "Holds low-confidence or life-safety cases for authorized staff or admin sign-off.",
  },
  {
    step: "5",
    title: "Audited completion",
    desc: "Records every status transition in an append-only log until confirmed closed.",
  },
] as const;

export function LoginPage() {
  const { login, loading, error, clearError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath =
    (location.state as { from?: string } | null)?.from ?? "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    clearError();
    setValidationError(null);

    const parsed = LoginRequestSchema.safeParse({ email, password });
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues[0]?.message ?? "Check your email and password."
      );
      return;
    }

    try {
      await login(parsed.data);
      navigate(fromPath, { replace: true });
    } catch {
      // AuthContext stores and displays the error safely
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* Product Introduction & Workflow Overview */}
        <section
          aria-label="CampusFix workflow overview"
          className="space-y-6 rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-6 shadow-[var(--cf-shadow-xs)] sm:p-8 lg:col-span-7"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cf-info-border)] bg-[var(--cf-brand-primary-subtle)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-brand-primary)]">
            <SparklesIcon className="h-3.5 w-3.5" />
            <span>CampusFix · AI Operations Workflow</span>
          </div>

          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--cf-text-primary)] sm:text-[28px] sm:leading-tight">
              Campus maintenance and IT requests, routed with human safeguards.
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--cf-text-secondary)]">
              Students and staff submit facility or IT problems once. CampusFix
              structures each ticket, checks SLA policies, and escalates
              uncertain or hazardous issues to an authorized reviewer.
            </p>
          </div>

          <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-canvas)] p-4 sm:p-5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
              End-to-End Bounded Workflow
            </h2>
            <ol className="mt-3 space-y-2.5">
              {WORKFLOW_STEPS.map((item) => (
                <li key={item.step} className="flex items-start gap-3 text-xs">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--cf-info-border)] bg-[var(--cf-info-bg)] font-mono text-[11px] font-semibold text-[var(--cf-info-text)]">
                    {item.step}
                  </span>
                  <div>
                    <span className="font-semibold text-[var(--cf-text-primary)]">
                      {item.title}
                    </span>
                    <span className="text-[var(--cf-text-secondary)]">
                      {" "}
                      — {item.desc}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/70 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-text-primary)]">
                <UserCheckIcon className="h-3.5 w-3.5 text-[var(--cf-brand-primary)]" />
                <span>Requester</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--cf-text-secondary)]">
                Report issues, inspect tool traces, clarify missing rooms, and
                confirm closure.
              </p>
            </div>
            <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/70 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-text-primary)]">
                <CheckCircleIcon className="h-3.5 w-3.5 text-[var(--cf-brand-accent)]" />
                <span>Staff</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--cf-text-secondary)]">
                Work scoped queues, approve escalations, and record repair notes.
              </p>
            </div>
            <div className="rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/70 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-text-primary)]">
                <ShieldAlertIcon className="h-3.5 w-3.5 text-[var(--cf-danger-solid)]" />
                <span>Admin</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--cf-text-secondary)]">
                Review escalated risks, manage SLA policies, and monitor audit
                trails.
              </p>
            </div>
          </div>
        </section>

        {/* Sign-In Card */}
        <section
          aria-label="Account sign in"
          className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-6 shadow-[var(--cf-shadow-xs)] sm:p-8 lg:col-span-5"
        >
          <h2 className="text-xl font-semibold text-[var(--cf-text-primary)]">
            Sign in to CampusFix
          </h2>
          <p className="mt-1 text-sm text-[var(--cf-text-secondary)]">
            Access your role-scoped workspace via verified JWT session auth.
          </p>

          {(validationError || error) && (
            <div
              role="alert"
              aria-live="assertive"
              className="mt-4 rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--cf-danger-text)]"
            >
              {validationError ?? error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold text-[var(--cf-text-primary)]"
              >
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="requester@campusfix.demo"
                className="mt-1.5 block min-h-[40px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:border-[var(--cf-border-focus)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-[var(--cf-text-primary)]"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter local account password"
                  className="block min-h-[40px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] py-2 pl-3 pr-10 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:border-[var(--cf-border-focus)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-[var(--cf-text-muted)] hover:bg-[var(--cf-bg-subtle)] hover:text-[var(--cf-text-primary)]"
                >
                  {showPassword ? (
                    <EyeOffIcon className="h-4 w-4" />
                  ) : (
                    <EyeIcon className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[42px] w-full items-center justify-center rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <div className="mt-6 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)] p-3.5 text-xs text-[var(--cf-text-secondary)]">
            <p className="font-semibold text-[var(--cf-text-primary)]">
              Local Non-Production Demo Accounts
            </p>
            <p className="mt-1 leading-relaxed">
              Select a synthetic role email below when local demo seeding is
              enabled, then enter your local demo password.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    clearError();
                    setValidationError(null);
                    setEmail(acc.email);
                  }}
                  className="inline-flex min-h-[30px] items-center rounded-[var(--cf-radius-sm)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-nav-active)]"
                >
                  {acc.role}: <span className="ml-1 font-mono">{acc.email}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
