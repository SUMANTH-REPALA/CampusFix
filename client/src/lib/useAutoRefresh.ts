import { useEffect, useRef } from "react";

/**
 * Triggers a background refresh callback when the window regains focus,
 * becomes visible, or on a bounded interval while visible.
 */
export function useAutoRefresh(
  onRefresh: () => void | Promise<void>,
  enabled = true,
  intervalMs = 10_000
): void {
  const callbackRef = useRef(onRefresh);

  useEffect(() => {
    callbackRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const trigger = () => {
      if (document.visibilityState === "visible") {
        void callbackRef.current();
      }
    };

    window.addEventListener("focus", trigger);
    document.addEventListener("visibilitychange", trigger);
    const timer = window.setInterval(trigger, intervalMs);

    return () => {
      window.removeEventListener("focus", trigger);
      document.removeEventListener("visibilitychange", trigger);
      window.clearInterval(timer);
    };
  }, [enabled, intervalMs]);
}
