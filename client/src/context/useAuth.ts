import { createContext, useContext } from "react";
import type { AuthUser, LoginRequest, UserRole } from "@campusfix/shared";

export interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  error: string | null;
  login: (credentials: LoginRequest) => Promise<void>;
  loginDemo: (role: UserRole) => Promise<void>;
  loginReviewerDemo: (role: UserRole, reviewerCode: string) => Promise<void>;
  logout: () => void;
  clearError: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
