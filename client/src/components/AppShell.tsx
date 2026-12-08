import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { useHealthStatus } from "../lib/useHealthStatus";
import { CommandPalette } from "./CommandPalette";
import { EmergencyNotice } from "./EmergencyNotice";
import {
  ChartBarIcon,
  CloseIcon,
  CommandIcon,
  InboxIcon,
  LogOutIcon,
  MenuIcon,
  OverviewIcon,
  PlusIcon,
  QueueIcon,
  SearchIcon,
  ShieldAlertIcon,
} from "./Icons";

interface AppShellProps {
  children: ReactNode;
}

const ROUTE_TITLES: Record<string, { full: string; short: string }> = {
  "/": { full: "Service Desk", short: "Service Desk" },
  "/requests": { full: "My Requests", short: "Requests" },
  "/staff": { full: "Staff Queue & Triage", short: "Staff Queue" },
  "/admin": { full: "Admin Operations Dashboard", short: "Admin Metrics" },
  "/login": { full: "Sign In", short: "Sign In" },
};

export function AppShell({ children }: AppShellProps) {
  const { user, logout } = useAuth();
  const { health, loading: healthLoading, error: healthError } = useHealthStatus();
  const location = useLocation();
  const [drawerOpenPath, setDrawerOpenPath] = useState<string | null>(null);
  const [healthOpenPath, setHealthOpenPath] = useState<string | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const drawerOpen = drawerOpenPath === location.pathname;
  const healthOpen = healthOpenPath === location.pathname;
  const pageHeading = ROUTE_TITLES[location.pathname] ?? {
    full: "CampusFix",
    short: "CampusFix",
  };

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && user) {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }
      if (e.key === "Escape") {
        if (commandOpen) setCommandOpen(false);
        if (safetyModalOpen) setSafetyModalOpen(false);
        if (drawerOpen) {
          setDrawerOpenPath(null);
          menuBtnRef.current?.focus();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandOpen, safetyModalOpen, drawerOpen, user]);

  const navItems = [
    {
      to: "/",
      label: "Service Desk",
      end: true,
      icon: OverviewIcon,
      visible: Boolean(user),
    },
    {
      to: "/requests",
      label: "My Requests",
      end: false,
      icon: InboxIcon,
      visible: Boolean(user),
    },
    {
      to: "/staff",
      label: "Staff Queue",
      end: false,
      icon: QueueIcon,
      visible: user?.role === "staff" || user?.role === "admin",
    },
    {
      to: "/admin",
      label: "Admin Metrics",
      end: false,
      icon: ChartBarIcon,
      visible: user?.role === "admin",
    },
  ].filter((item) => item.visible);

  const healthBadge = (
    <div className="relative">
      <button
        type="button"
        onClick={() =>
          setHealthOpenPath((prev) =>
            prev === location.pathname ? null : location.pathname
          )
        }
        aria-expanded={healthOpen}
        aria-live="polite"
        aria-label={
          healthLoading
            ? "Checking API status"
            : health?.ok
              ? `API Online (${health.ai.model})`
              : "API Offline"
        }
        className="inline-flex min-h-[34px] items-center gap-2 rounded-full border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] px-3 py-1 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-subtle)]"
      >
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${
            healthLoading
              ? "bg-amber-400"
              : health?.ok
                ? "bg-emerald-500"
                : "bg-rose-500"
          }`}
        />
        <span className="whitespace-nowrap">
          {healthLoading ? (
            "Checking API..."
          ) : health?.ok ? (
            <>
              API Online
              <span className="hidden md:inline"> ({health.ai.model})</span>
            </>
          ) : (
            `API Offline${healthError ? `: ${healthError}` : ""}`
          )}
        </span>
      </button>

      {healthOpen && health && (
        <div
          role="dialog"
          aria-label="System connectivity status"
          className="absolute right-0 z-40 mt-2 w-72 rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-4 text-xs shadow-[var(--cf-shadow-md)]"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--cf-text-primary)]">
              Backend Readiness
            </span>
            <button
              type="button"
              onClick={() => setHealthOpenPath(null)}
              aria-label="Close system status"
              className="rounded p-1 text-[var(--cf-text-muted)] hover:bg-[var(--cf-bg-subtle)]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
          <dl className="mt-2.5 space-y-2 text-[var(--cf-text-secondary)]">
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--cf-text-muted)]">Database</dt>
              <dd className="font-medium capitalize">{health.database.status}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--cf-text-muted)]">AI Classifier</dt>
              <dd className="font-mono text-[11px]">
                {health.ai.configured
                  ? `${health.ai.model} (ready)`
                  : "Deterministic fallback"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--cf-text-muted)]">Environment</dt>
              <dd className="font-mono">{health.environment}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );

  // Clean Public Entry / Login Shell
  if (!user) {
    return (
      <div className="min-h-screen bg-[var(--cf-bg-canvas)] text-[var(--cf-text-primary)]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--cf-radius-md)] focus:bg-[var(--cf-brand-primary)] focus:px-3.5 py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
        >
          Skip to main content
        </a>

        <header className="border-b border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)]">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <Link to="/login" className="flex items-center gap-2.5 rounded">
              <span className="flex h-8 w-8 items-center justify-center rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] text-xs font-bold text-white">
                CF
              </span>
              <span>
                <span className="block text-sm font-semibold text-[var(--cf-text-primary)]">
                  CampusFix
                </span>
                <span className="block text-[11px] text-[var(--cf-text-muted)]">
                  Maintenance &amp; IT Operations
                </span>
              </span>
            </Link>
            {healthBadge}
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="focus:outline-none">
          {children}
        </main>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between gap-6">
      <div className="space-y-6">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-[var(--cf-radius-md)] px-1 py-1"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] text-xs font-bold text-white">
            CF
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-[var(--cf-text-primary)]">
              CampusFix
            </span>
            <span className="block truncate text-[11px] text-[var(--cf-text-muted)]">
              Service Operations
            </span>
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-[40px] items-center gap-2.5 rounded-[var(--cf-radius-md)] px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-[var(--cf-bg-nav-active)] text-[var(--cf-brand-primary)] font-semibold"
                      : "text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-subtle)] hover:text-[var(--cf-text-primary)]"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2.5 border-t border-[var(--cf-border-default)] pt-4">
        <button
          type="button"
          onClick={() => setSafetyModalOpen(true)}
          className="flex min-h-[34px] w-full items-center gap-2 rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)]/70 bg-[var(--cf-danger-bg)]/50 px-3 py-1.5 text-left text-xs font-medium text-[var(--cf-danger-text)] hover:bg-[var(--cf-danger-bg)]"
        >
          <ShieldAlertIcon className="h-3.5 w-3.5 shrink-0 text-[var(--cf-danger-solid)]" />
          <span>Emergency Protocol</span>
        </button>

        <div className="rounded-[var(--cf-radius-md)] bg-[var(--cf-bg-subtle)] px-3 py-2.5">
          <p className="truncate text-xs font-semibold text-[var(--cf-text-primary)]">
            {user.fullName}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] uppercase text-[var(--cf-text-muted)]">
            {user.role} · {user.queueScope ?? "own-requests"}
          </p>
        </div>

        <button
          type="button"
          onClick={logout}
          className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-[var(--cf-bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-subtle)]"
        >
          <LogOutIcon className="h-3.5 w-3.5 shrink-0" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--cf-bg-canvas)] text-[var(--cf-text-primary)] lg:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--cf-radius-md)] focus:bg-[var(--cf-brand-primary)] focus:px-3.5 py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-4 lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Slide-over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setDrawerOpenPath(null)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-4 shadow-[var(--cf-shadow-md)]">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpenPath(null);
                  menuBtnRef.current?.focus();
                }}
                aria-label="Close navigation menu"
                className="flex h-9 w-9 items-center justify-center rounded-[var(--cf-radius-md)] text-[var(--cf-text-muted)] hover:bg-[var(--cf-bg-subtle)]"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)]/95 backdrop-blur-xs">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                ref={menuBtnRef}
                type="button"
                onClick={() => setDrawerOpenPath(location.pathname)}
                aria-label="Open navigation menu"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-subtle)] lg:hidden"
              >
                <MenuIcon className="h-4 w-4" />
              </button>
              <span className="truncate text-sm font-semibold text-[var(--cf-text-primary)] sm:hidden">
                {pageHeading.short}
              </span>
              <span className="hidden truncate text-base font-semibold text-[var(--cf-text-primary)] sm:inline">
                {pageHeading.full}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="Open quick search"
                className="inline-flex min-h-[34px] items-center gap-2 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-subtle)]/80 px-2.5 py-1 text-xs text-[var(--cf-text-muted)] hover:border-[var(--cf-border-strong)] hover:text-[var(--cf-text-primary)]"
              >
                <SearchIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Quick search</span>
                <kbd className="hidden items-center gap-0.5 rounded border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--cf-text-muted)] md:inline-flex">
                  <CommandIcon className="h-2.5 w-2.5" />K
                </kbd>
              </button>

              {location.pathname !== "/requests" && (
                <Link
                  to="/requests?new=1"
                  className="hidden min-h-[34px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)] sm:inline-flex"
                >
                  <PlusIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-nowrap">Report Issue</span>
                </Link>
              )}

              {healthBadge}
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 focus:outline-none sm:px-6"
        >
          {children}
        </main>
      </div>

      {/* Command Palette */}
      {commandOpen && (
        <CommandPalette
          onClose={() => setCommandOpen(false)}
          onOpenSafety={() => setSafetyModalOpen(true)}
        />
      )}

      {/* Emergency Protocol Dialog */}
      {safetyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Emergency safety escalation guidance"
        >
          <div
            className="fixed inset-0"
            onClick={() => setSafetyModalOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] p-5 shadow-[var(--cf-shadow-md)]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
                Campus Safety Escalation Protocol
              </h2>
              <button
                type="button"
                onClick={() => setSafetyModalOpen(false)}
                aria-label="Close emergency guidance"
                className="flex h-8 w-8 items-center justify-center rounded-[var(--cf-radius-md)] text-[var(--cf-text-muted)] hover:bg-[var(--cf-bg-subtle)]"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
            <EmergencyNotice />
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setSafetyModalOpen(false)}
                className="min-h-[36px] rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--cf-brand-primary-hover)]"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
