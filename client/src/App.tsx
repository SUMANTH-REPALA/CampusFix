import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import { useAuth } from "./context/useAuth";
import { LoginPage } from "./pages/LoginPage";
import { WorkspaceHomePage } from "./pages/WorkspaceHomePage";

function LoginRedirectWrapper() {
  const { user } = useAuth();
  if (user) {
    return <Navigate to="/" replace />;
  }
  return <LoginPage />;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppShell>
          <Routes>
            <Route path="/login" element={<LoginRedirectWrapper />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <WorkspaceHomePage sectionTitle="CampusFix Workspace Overview" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/requests"
              element={
                <ProtectedRoute>
                  <WorkspaceHomePage sectionTitle="Maintenance & IT Requests (Batch 2)" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/staff"
              element={
                <ProtectedRoute allowedRoles={["staff", "admin"]}>
                  <WorkspaceHomePage sectionTitle="Staff Queue & Updates (Batch 2)" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <WorkspaceHomePage sectionTitle="Admin Operations Console (Batch 2)" />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
