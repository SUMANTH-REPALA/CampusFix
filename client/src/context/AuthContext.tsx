import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AuthUser, LoginRequest, UserRole } from "@campusfix/shared";
import {
  fetchCurrentUser,
  loginWithDemoRole,
  loginWithPassword,
  loginWithReviewerDemo,
} from "../lib/api";
import { AuthContext, type AuthContextValue } from "./useAuth";

const TOKEN_STORAGE_KEY = "campusfix_session_token";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(token));
  const [error, setError] = useState<string | null>(null);
  const skipNextVerifyTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token) {
      return;
    }
    if (skipNextVerifyTokenRef.current === token) {
      skipNextVerifyTokenRef.current = null;
      return;
    }

    let active = true;
    fetchCurrentUser(token)
      .then((verifiedUser) => {
        if (!active) return;
        setUser(verifiedUser);
        setError(null);
      })
      .catch(() => {
        if (!active) return;
        try {
          window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
        } catch {
          // ignore storage unavailability
        }
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const login = useCallback(async (credentials: LoginRequest) => {
    setLoading(true);
    setError(null);
    try {
      const result = await loginWithPassword(credentials);
      skipNextVerifyTokenRef.current = result.token;
      try {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, result.token);
      } catch {
        // fallback to in-memory session
      }
      setToken(result.token);
      setUser(result.user);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to sign in";
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const loginDemo = useCallback(async (role: UserRole) => {
    setLoading(true);
    setError(null);
    try {
      const result = await loginWithDemoRole(role);
      skipNextVerifyTokenRef.current = result.token;
      try {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, result.token);
      } catch {
        // fallback to in-memory session
      }
      setToken(result.token);
      setUser(result.user);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to sign in";
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const loginReviewerDemo = useCallback(
    async (role: UserRole, reviewerCode: string) => {
      setLoading(true);
      setError(null);
      try {
        const result = await loginWithReviewerDemo(role, reviewerCode);
        skipNextVerifyTokenRef.current = result.token;
        try {
          window.sessionStorage.setItem(TOKEN_STORAGE_KEY, result.token);
        } catch {
          // fallback to in-memory session
        }
        setToken(result.token);
        setUser(result.user);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unable to verify reviewer access";
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const logout = useCallback(() => {
    skipNextVerifyTokenRef.current = null;
    try {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
    setToken(null);
    setUser(null);
    setError(null);
    setLoading(false);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      loading,
      error,
      login,
      loginDemo,
      loginReviewerDemo,
      logout,
      clearError,
    }),
    [
      user,
      token,
      loading,
      error,
      login,
      loginDemo,
      loginReviewerDemo,
      logout,
      clearError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
