import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { MainLayout } from "./components/layout/MainLayout";
import { AdminLayout } from "./components/layout/AdminLayout";
import { PageLoadingFallback } from "./components/PageLoadingFallback";
import { AuthTenantProvider } from "./context/AuthTenantContext";
import { RequireAuth } from "./components/auth/RequireAuth";
import { RoleGuard } from "./components/auth/RoleGuard";

const Dashboard = lazy(() =>
  import("./pages/Dashboard").then((m) => ({ default: m.Dashboard }))
);
const PumpDetails = lazy(() =>
  import("./pages/PumpDetails").then((m) => ({ default: m.PumpDetails }))
);
const Alerts = lazy(() => import("./pages/Alerts").then((m) => ({ default: m.Alerts })));
const FleetDashboard = lazy(() =>
  import("./pages/FleetDashboard").then((m) => ({ default: m.FleetDashboard }))
);
const Analytics = lazy(() =>
  import("./pages/Analytics").then((m) => ({ default: m.Analytics }))
);
const Planner = lazy(() => import("./pages/Planner").then((m) => ({ default: m.Planner })));
const Insights = lazy(() =>
  import("./pages/Insights").then((m) => ({ default: m.Insights }))
);
const FailureIntelligence = lazy(() =>
  import("./pages/FailureIntelligence").then((m) => ({ default: m.FailureIntelligence }))
);
const Settings = lazy(() =>
  import("./pages/Settings").then((m) => ({ default: m.Settings }))
);
const Login = lazy(() => import("./pages/Login").then((m) => ({ default: m.Login })));
const AdminSettings = lazy(() =>
  import("./pages/admin/AdminSettings").then((m) => ({ default: m.AdminSettings }))
);

function App() {
  return (
    <BrowserRouter>
      <AuthTenantProvider>
        <Suspense fallback={<PageLoadingFallback />}>
          <Routes>
            <Route path="/login" element={<Login />} />

            <Route
              path="/admin"
              element={
                <RequireAuth>
                  <RoleGuard allow={["admin"]}>
                    <AdminLayout />
                  </RoleGuard>
                </RequireAuth>
              }
            >
              <Route path="settings" element={<AdminSettings />} />
              <Route index element={<Navigate to="settings" replace />} />
            </Route>

            <Route
              path="/"
              element={
                <RequireAuth>
                  <RoleGuard allow={["client"]}>
                    <MainLayout />
                  </RoleGuard>
                </RequireAuth>
              }
            >
              <Route index element={<Navigate to="/overview" replace />} />
              <Route path="overview" element={<Dashboard />} />
              <Route path="fleet" element={<FleetDashboard />} />
              <Route path="pumps" element={<PumpDetails />} />
              <Route path="alerts" element={<Alerts />} />
              <Route path="analytics" element={<Analytics />} />
              <Route path="planner" element={<Planner />} />
              <Route path="insights" element={<Insights />} />
              <Route path="failure-intelligence" element={<FailureIntelligence />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/overview" replace />} />
            </Route>

            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </AuthTenantProvider>
    </BrowserRouter>
  );
}

export default App;
