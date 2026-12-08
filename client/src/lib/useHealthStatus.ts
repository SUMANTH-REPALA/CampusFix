import { useEffect, useState } from "react";
import type { HealthResponse } from "@campusfix/shared";
import { fetchHealth } from "./api";

export interface HealthHookState {
  health: HealthResponse | null;
  loading: boolean;
  error: string | null;
}

export function useHealthStatus(): HealthHookState {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchHealth()
      .then((data) => {
        if (!active) return;
        setHealth(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setHealth(null);
        setError(
          err instanceof Error ? err.message : "Backend health check failed"
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return { health, loading, error };
}
