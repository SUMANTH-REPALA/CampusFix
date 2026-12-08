import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { useHealthStatus } from "../lib/useHealthStatus";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const { user, logout } = useAuth();
  const { health, loading: healthLoading, error: healthError } = useHealthStatus();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-blue-600 focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="text-lg font-bold tracking-tight text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            >
              CampusFix
            </Link>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
              Operations &amp; Service Agent
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div
              aria-live="polite"
              className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  healthLoading
                    ? "bg-amber-400"
                    : health?.ok
                      ? "bg-emerald-500"
                      : "bg-rose-500"
                }`}
              />
              <span className="font-medium text-slate-700">
                {healthLoading
                  ? "Checking API..."
                  : health?.ok
                    ? `API Online (${health.ai.model})`
                    : `API Offline${healthError ? `: ${healthError}` : ""}`}
              </span>
            </div>

            {user && (
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-800">
                  {user.fullName} ·{" "}
                  <span className="font-mono uppercase">{user.role}</span>
                </span>
                <button
                  type="button"
                  onClick={logout}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>

        {user && (
          <nav
            aria-label="Primary navigation"
            className="border-t border-slate-100 bg-slate-50/70"
          >
            <div className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 py-2 sm:px-6">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `rounded-md px-3 py-1.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isActive
                      ? "bg-blue-600 text-white"
                      : "text-slate-700 hover:bg-slate-200/70"
                  }`
                }
              >
                Overview
              </NavLink>
              <NavLink
                to="/requests"
                className={({ isActive }) =>
                  `rounded-md px-3 py-1.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isActive
                      ? "bg-blue-600 text-white"
                      : "text-slate-700 hover:bg-slate-200/70"
                  }`
                }
              >
                Requests
              </NavLink>
              {(user.role === "staff" || user.role === "admin") && (
                <NavLink
                  to="/staff"
                  className={({ isActive }) =>
                    `rounded-md px-3 py-1.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isActive
                        ? "bg-blue-600 text-white"
                        : "text-slate-700 hover:bg-slate-200/70"
                    }`
                  }
                >
                  Staff Queue
                </NavLink>
              )}
              {user.role === "admin" && (
                <NavLink
                  to="/admin"
                  className={({ isActive }) =>
                    `rounded-md px-3 py-1.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isActive
                        ? "bg-blue-600 text-white"
                        : "text-slate-700 hover:bg-slate-200/70"
                    }`
                  }
                >
                  Admin Dashboard
                </NavLink>
              )}
            </div>
          </nav>
        )}
      </header>

      <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
        <div className="mx-auto max-w-6xl sm:px-2">
          <strong>Safety Notice:</strong> CampusFix is a service-request
          automation prototype. For immediate life-safety emergencies (fire, gas
          leak, electrical shock, severe flooding), follow your institution&apos;s
          official emergency and campus security procedures directly.
        </div>
      </div>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-6xl px-4 py-6 focus:outline-none sm:px-6"
      >
        {children}
      </main>
    </div>
  );
}
