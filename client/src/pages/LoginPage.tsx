import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LoginRequestSchema, type UserRole } from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import {
  CheckCircleIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldAlertIcon,
  UserCheckIcon,
} from "../components/Icons";

const DEMO_ROLES: readonly {
  role: UserRole;
  label: string;
  icon: typeof UserCheckIcon;
}[] = [
  { role: "requester", label: "User", icon: UserCheckIcon },
  { role: "staff", label: "Staff", icon: CheckCircleIcon },
  { role: "admin", label: "Admin", icon: ShieldAlertIcon },
] as const;

export function LoginPage() {
  const { login, loginDemo, loading, error, clearError } = useAuth();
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
        parsed.error.issues[0]?.message ?? "Enter a valid email and password."
      );
      return;
    }

    try {
      await login(parsed.data);
      navigate(fromPath, { replace: true });
    } catch {
      // AuthContext stores safe error message
    }
  }

  async function handleDemoLogin(role: UserRole) {
    clearError();
    setValidationError(null);
    try {
      await loginDemo(role);
      navigate(fromPath, { replace: true });
    } catch {
      // AuthContext displays safe error message
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center justify-center px-4 py-10">
      <section
        aria-label="Account sign in"
        className="cf-glass-elevated w-full rounded-[var(--cf-radius-lg)] p-6 sm:p-8"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] text-sm font-bold text-white shadow-sm">
            CF
          </span>
          <div>
            <h1 className="text-xl font-semibold text-[var(--cf-text-primary)]">
              CampusFix
            </h1>
            <p className="text-xs text-[var(--cf-text-muted)]">
              Service &amp; IT Portal
            </p>
          </div>
        </div>

        {(validationError || error) && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-5 rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--cf-danger-text)]"
          >
            {validationError ?? error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label
              htmlFor="login-email"
              className="block text-xs font-semibold text-[var(--cf-text-primary)]"
            >
              Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@campus.edu"
              className="mt-1.5 block min-h-[42px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/85 px-3.5 py-2 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:border-[var(--cf-border-focus)] focus:bg-white focus:outline-none"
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
                placeholder="Password"
                className="block min-h-[42px] w-full rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/85 py-2 pl-3.5 pr-10 text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:border-[var(--cf-border-focus)] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-[var(--cf-text-muted)] hover:bg-slate-100 hover:text-[var(--cf-text-primary)]"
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
            className="flex min-h-[44px] w-full items-center justify-center rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--cf-brand-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <div className="mt-6 border-t border-[var(--cf-border-default)] pt-5">
          <p className="text-xs font-medium text-[var(--cf-text-muted)]">
            Quick demo access
          </p>
          <div className="mt-2.5 grid grid-cols-3 gap-2.5">
            {DEMO_ROLES.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.role}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin(item.role)}
                  className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-white/85 px-3 py-2 text-xs font-semibold text-[var(--cf-text-primary)] shadow-xs transition hover:border-[var(--cf-brand-primary)] hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Icon className="h-3.5 w-3.5 text-[var(--cf-brand-primary)]" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
