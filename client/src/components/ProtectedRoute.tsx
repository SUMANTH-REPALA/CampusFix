import { Link, Navigate, useLocation } from "react-router-dom";
import type { UserRole } from "@campusfix/shared";
import type { ReactNode } from "react";
import { useAuth } from "../context/useAuth";
import { ShieldAlertIcon } from "./Icons";

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: readonly UserRole[];
}

export function ProtectedRoute({
  children,
  allowedRoles,
}: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[60vh] items-center justify-center px-4"
      >
        <div className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] px-6 py-5 shadow-[var(--cf-shadow-xs)]">
          <p className="text-sm font-medium text-[var(--cf-text-secondary)]">
            Verifying CampusFix session...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div
          role="alert"
          className="rounded-[var(--cf-radius-lg)] border border-[var(--cf-warning-border)] bg-[var(--cf-warning-bg)] p-6 text-[var(--cf-warning-text)] shadow-[var(--cf-shadow-xs)]"
        >
          <div className="flex items-start gap-3">
            <ShieldAlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <h1 className="text-base font-semibold">Access Restricted</h1>
              <p className="mt-1 text-sm">
                Your verified role (
                <span className="font-mono font-semibold">{user.role}</span>)
                does not have permission to view this section.
              </p>
              <Link
                to="/"
                className="mt-4 inline-flex items-center rounded-[var(--cf-radius-md)] border border-[var(--cf-warning-border)] bg-[var(--cf-bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-subtle)]"
              >
                Return to Overview
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
