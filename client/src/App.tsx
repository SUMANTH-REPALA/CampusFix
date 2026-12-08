import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import { useAuth } from "./context/useAuth";
import { LoginPage } from "./pages/LoginPage";
import { WorkspaceHomePage } from "./pages/WorkspaceHomePage";
import { RequestsPage } from "./pages/RequestsPage";
import { StaffOverviewPage } from "./pages/StaffOverviewPage";
import { StaffQueuePage } from "./pages/StaffQueuePage";
import { AdminDashboardPage } from "./pages/AdminDashboardPage";

function LoginRedirectWrapper() {
  const { user } = useAuth();
  if (user) {
    return <Navigate to="/" replace />;
  }
  return <LoginPage />;
}

function RoleHomePage() {
  const { user } = useAuth();
  if (user?.role === "staff") {
    return <StaffOverviewPage />;
  }
  if (user?.role === "admin") {
    return <AdminDashboardPage />;
  }
  return <WorkspaceHomePage sectionTitle="Campus Help Desk" />;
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
                  <RoleHomePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/requests"
              element={
                <ProtectedRoute allowedRoles={["requester"]}>
                  <RequestsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/staff"
              element={
                <ProtectedRoute allowedRoles={["staff", "admin"]}>
                  <StaffQueuePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <AdminDashboardPage />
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
