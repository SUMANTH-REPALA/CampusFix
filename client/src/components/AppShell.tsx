import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { formatRoleLabel } from "../lib/formatters";
import { useHealthStatus } from "../lib/useHealthStatus";
import { CommandPalette } from "./CommandPalette";
import { EmergencyNotice } from "./EmergencyNotice";
import {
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

function getRouteHeading(
  pathname: string,
  role: string | undefined
): { full: string; short: string } {
  if (pathname === "/") {
    if (role === "staff") {
      return { full: "Technician Workspace", short: "Workspace" };
    }
    if (role === "admin") {
      return { full: "Operations Command Center", short: "Operations" };
    }
    return { full: "Help Desk", short: "Help Desk" };
  }
  if (pathname === "/requests") {
    return { full: "My Requests", short: "Requests" };
  }
  if (pathname === "/staff") {
    return role === "admin"
      ? { full: "Escalation & Queue Oversight", short: "Escalations" }
      : { full: "Work Queue", short: "Work Queue" };
  }
  if (pathname === "/admin") {
    return { full: "Operations Command Center", short: "Operations" };
  }
  if (pathname === "/login") {
    return { full: "Sign In", short: "Sign In" };
  }
  return { full: "CampusFix", short: "CampusFix" };
}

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
  const pageHeading = getRouteHeading(location.pathname, user?.role);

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
      label:
        user?.role === "staff"
          ? "Work Overview"
          : user?.role === "admin"
            ? "Operations"
            : "Help Desk",
      end: true,
      icon: OverviewIcon,
      visible: Boolean(user),
    },
    {
      to: "/requests",
      label: "My Requests",
      end: false,
      icon: InboxIcon,
      visible: user?.role === "requester",
    },
    {
      to: "/staff",
      label: user?.role === "admin" ? "Escalation Queue" : "Work Queue",
      end: false,
      icon: QueueIcon,
      visible: user?.role === "staff" || user?.role === "admin",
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
            ? "Checking system status"
            : health?.ok
              ? "System Ready"
              : "System Offline"
        }
        className="cf-glass-subtle inline-flex min-h-[34px] items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-[var(--cf-text-secondary)] transition hover:bg-white/80"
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
          {healthLoading
            ? "Connecting..."
            : health?.ok
              ? "Connected"
              : "Offline"}
        </span>
      </button>

      {healthOpen && (
        <div
          role="dialog"
          aria-label="System connectivity status"
          className="cf-glass-elevated absolute right-0 z-40 mt-2 w-64 rounded-[var(--cf-radius-lg)] p-4 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--cf-text-primary)]">
              System Status
            </span>
            <button
              type="button"
              onClick={() => setHealthOpenPath(null)}
              aria-label="Close system status"
              className="rounded p-1 text-[var(--cf-text-muted)] hover:bg-slate-100"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
          {health ? (
            <dl className="mt-2.5 space-y-2 text-[var(--cf-text-secondary)]">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--cf-text-muted)]">Database</dt>
                <dd className="font-medium capitalize">{health.database.status}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--cf-text-muted)]">Routing</dt>
                <dd className="font-medium">
                  {health.ai.configured ? "Smart Routing" : "Standard Rules"}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2.5 text-[var(--cf-text-muted)]">
              {healthError ?? "Unable to reach service."}
            </p>
          )}
        </div>
      )}
    </div>
  );

  // Clean Public Entry / Login Shell
  if (!user) {
    return (
      <div className="cf-ambient-canvas min-h-screen text-[var(--cf-text-primary)]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--cf-radius-md)] focus:bg-[var(--cf-brand-primary)] focus:px-3.5 py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
        >
          Skip to main content
        </a>

        <header className="cf-glass sticky top-0 z-30 border-x-0 border-t-0">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <Link to="/login" className="flex items-center gap-2.5 rounded">
              <span className="flex h-8 w-8 items-center justify-center rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] text-xs font-bold text-white shadow-xs">
                CF
              </span>
              <span className="text-sm font-semibold text-[var(--cf-text-primary)]">
                CampusFix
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
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] text-xs font-bold text-white shadow-xs">
            CF
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-[var(--cf-text-primary)]">
              CampusFix
            </span>
            <span className="block truncate text-[11px] text-[var(--cf-text-muted)]">
              Campus Services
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
          className="flex min-h-[34px] w-full items-center gap-2 rounded-[var(--cf-radius-md)] border border-[var(--cf-danger-border)] bg-[var(--cf-danger-bg)] px-3 py-1.5 text-left text-xs font-medium text-[var(--cf-danger-text)] transition hover:bg-rose-100/80"
        >
          <ShieldAlertIcon className="h-3.5 w-3.5 shrink-0 text-[var(--cf-danger-solid)]" />
          <span>Emergency Safety</span>
        </button>

        <div className="cf-glass-subtle rounded-[var(--cf-radius-md)] px-3 py-2.5">
          <p className="truncate text-xs font-semibold text-[var(--cf-text-primary)]">
            {user.fullName}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-[var(--cf-text-muted)]">
            {formatRoleLabel(user.role)}
          </p>
        </div>

        <button
          type="button"
          onClick={logout}
          className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-[var(--cf-radius-md)] border border-[var(--cf-border-strong)] bg-white/80 px-3 py-2 text-xs font-semibold text-[var(--cf-text-secondary)] transition hover:bg-white"
        >
          <LogOutIcon className="h-3.5 w-3.5 shrink-0" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="cf-ambient-canvas min-h-screen text-[var(--cf-text-primary)] lg:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--cf-radius-md)] focus:bg-[var(--cf-brand-primary)] focus:px-3.5 py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Frosted Sidebar */}
      <aside className="cf-glass hidden w-60 shrink-0 border-y-0 border-l-0 p-4 lg:sticky lg:top-0 lg:block lg:h-screen">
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
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-xs"
            onClick={() => setDrawerOpenPath(null)}
          />
          <div className="cf-glass-elevated relative z-10 flex w-72 max-w-[85vw] flex-col rounded-r-[var(--cf-radius-lg)] p-4">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpenPath(null);
                  menuBtnRef.current?.focus();
                }}
                aria-label="Close navigation menu"
                className="flex h-9 w-9 items-center justify-center rounded-[var(--cf-radius-md)] text-[var(--cf-text-muted)] hover:bg-white/70"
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
        <header className="cf-glass sticky top-0 z-30 border-x-0 border-t-0">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                ref={menuBtnRef}
                type="button"
                onClick={() => setDrawerOpenPath(location.pathname)}
                aria-label="Open navigation menu"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--cf-radius-md)] border border-[var(--cf-border-default)] bg-white/70 text-[var(--cf-text-secondary)] hover:bg-white lg:hidden"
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
                className="cf-glass-subtle inline-flex min-h-[34px] items-center gap-2 rounded-[var(--cf-radius-md)] px-2.5 py-1 text-xs text-[var(--cf-text-muted)] transition hover:bg-white/80 hover:text-[var(--cf-text-primary)]"
              >
                <SearchIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Search</span>
                <kbd className="hidden items-center gap-0.5 rounded border border-[var(--cf-border-default)] bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-[var(--cf-text-muted)] md:inline-flex">
                  <CommandIcon className="h-2.5 w-2.5" />K
                </kbd>
              </button>

              {user?.role === "requester" && location.pathname !== "/requests" && (
                <Link
                  to="/requests?new=1"
                  className="hidden min-h-[34px] items-center gap-1.5 rounded-[var(--cf-radius-md)] bg-[var(--cf-brand-primary)] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--cf-brand-primary-hover)] sm:inline-flex"
                >
                  <PlusIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-nowrap">New Request</span>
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
          <div className="cf-glass-elevated relative z-10 w-full max-w-lg rounded-[var(--cf-radius-lg)] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--cf-text-primary)]">
                Campus Emergency Guidance
              </h2>
              <button
                type="button"
                onClick={() => setSafetyModalOpen(false)}
                aria-label="Close emergency guidance"
                className="flex h-8 w-8 items-center justify-center rounded-[var(--cf-radius-md)] text-[var(--cf-text-muted)] hover:bg-slate-100"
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
