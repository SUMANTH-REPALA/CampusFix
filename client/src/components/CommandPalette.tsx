import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { RequestRecord } from "@campusfix/shared";
import { useAuth } from "../context/useAuth";
import { fetchRequests } from "../lib/api";
import { formatCategoryLabel } from "../lib/formatters";
import {
  ArrowRightIcon,
  ChartBarIcon,
  CloseIcon,
  InboxIcon,
  OverviewIcon,
  PlusIcon,
  QueueIcon,
  SearchIcon,
} from "./Icons";
import { RequestStateBadge } from "./StatusBadge";

interface CommandPaletteProps {
  onClose: () => void;
  onOpenSafety: () => void;
}

export function CommandPalette({
  onClose,
  onOpenSafety,
}: CommandPaletteProps) {
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [tickets, setTickets] = useState<RequestRecord[]>([]);
  const [loading, setLoading] = useState(() => Boolean(token));

  useEffect(() => {
    inputRef.current?.focus();
    if (!token) return;
    let cancelled = false;
    fetchRequests(token)
      .then((items) => {
        if (cancelled) return;
        setTickets(items);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const actions = useMemo(() => {
    const list = [
      {
        id: "new-request",
        label: "Report New Maintenance or IT Issue",
        hint: "Action",
        icon: PlusIcon,
        onSelect: () => navigate("/requests?new=1"),
      },
      {
        id: "nav-home",
        label: "Go to Service Desk Overview",
        hint: "Page",
        icon: OverviewIcon,
        onSelect: () => navigate("/"),
      },
      {
        id: "nav-requests",
        label: "Go to My Requests",
        hint: "Page",
        icon: InboxIcon,
        onSelect: () => navigate("/requests"),
      },
    ];

    if (user?.role === "staff" || user?.role === "admin") {
      list.push({
        id: "nav-staff",
        label: "Go to Staff Queue & Triage",
        hint: "Page",
        icon: QueueIcon,
        onSelect: () => navigate("/staff"),
      });
    }

    if (user?.role === "admin") {
      list.push({
        id: "nav-admin",
        label: "Go to Admin Operations Dashboard",
        hint: "Page",
        icon: ChartBarIcon,
        onSelect: () => navigate("/admin"),
      });
    }

    list.push({
      id: "safety-guide",
      label: "View Emergency Escalation Protocol",
      hint: "Safety",
      icon: ArrowRightIcon,
      onSelect: onOpenSafety,
    });

    return list;
  }, [navigate, onOpenSafety, user?.role]);

  const q = query.trim().toLowerCase();

  const matchingActions = useMemo(() => {
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q)
    );
  }, [actions, q]);

  const matchingTickets = useMemo(() => {
    const source = q
      ? tickets.filter(
          (t) =>
            t.ticketCode.toLowerCase().includes(q) ||
            t.title.toLowerCase().includes(q) ||
            t.building.toLowerCase().includes(q) ||
            formatCategoryLabel(t.normalizedCategory).toLowerCase().includes(q)
        )
      : tickets;
    return source.slice(0, 6);
  }, [tickets, q]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/45 px-4 pt-16 backdrop-blur-xs sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-[var(--cf-radius-lg)] border border-[var(--cf-border-default)] bg-[var(--cf-bg-surface)] shadow-[var(--cf-shadow-md)]">
        <div className="flex items-center gap-2.5 border-b border-[var(--cf-border-default)] px-4 py-3">
          <SearchIcon className="h-4 w-4 shrink-0 text-[var(--cf-text-muted)]" />
          <input
            ref={inputRef}
            id="command-palette-input"
            name="commandPaletteQuery"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tickets by CF code, building, or jump to a page..."
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--cf-text-primary)] placeholder:text-[var(--cf-text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick search"
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--cf-text-muted)] hover:bg-[var(--cf-bg-subtle)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2.5 space-y-3">
          {matchingActions.length > 0 && (
            <div>
              <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
                Quick Actions
              </p>
              <ul className="space-y-0.5">
                {matchingActions.map((act) => {
                  const Icon = act.icon;
                  return (
                    <li key={act.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          act.onSelect();
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-[var(--cf-radius-md)] px-2.5 py-2 text-left text-xs font-medium text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-nav-active)]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 text-[var(--cf-brand-primary)]" />
                          <span>{act.label}</span>
                        </span>
                        <span className="rounded bg-[var(--cf-bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--cf-text-muted)]">
                          {act.hint}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div>
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
              Authorized Tickets {loading ? "(loading...)" : ""}
            </p>
            {matchingTickets.length === 0 ? (
              <p className="px-2.5 py-3 text-xs text-[var(--cf-text-muted)]">
                No matching authorized tickets found.
              </p>
            ) : (
              <ul className="space-y-1">
                {matchingTickets.map((item) => {
                  const targetUrl =
                    user?.role === "staff" || user?.role === "admin"
                      ? `/staff?ticket=${item.id}`
                      : `/requests?ticket=${item.id}`;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(targetUrl);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-[var(--cf-radius-md)] px-2.5 py-2 text-left text-xs hover:bg-[var(--cf-bg-subtle)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-[var(--cf-text-muted)]">
                              {item.ticketCode}
                            </span>
                            <span className="truncate font-medium text-[var(--cf-text-primary)]">
                              {item.title}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-[var(--cf-text-muted)]">
                            {item.building} ·{" "}
                            {formatCategoryLabel(item.normalizedCategory)}
                          </p>
                        </div>
                        <RequestStateBadge state={item.state} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
