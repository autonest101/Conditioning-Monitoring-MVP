import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { AICopilot } from "../../modules/copilot/AICopilot";
import { ErrorBoundary } from "../ErrorBoundary";
import { ClientPageGuard } from "../auth/ClientPageGuard";
import { FeatureRouteGuard } from "../auth/FeatureRouteGuard";
import { useAuth } from "../../context/AuthContext";
import { FEATURE_AI_COPILOT, hasFeature } from "../../lib/featureAccess";
import { cn } from "../../lib/utils";
import { AccelUnitProvider } from "../../context/AccelUnitContext";
import { AssetSelectionProvider } from "../../context/AssetSelectionContext";

export function MainLayout() {
  const { allowedFeatures } = useAuth();
  const copilotOn = hasFeature(allowedFeatures, FEATURE_AI_COPILOT);

  return (
    <AccelUnitProvider>
      <AssetSelectionProvider>
        <div className="min-h-screen bg-background">
          <Sidebar />
          <main className={cn("pl-64", copilotOn && "pr-14")}>
            <ErrorBoundary fallbackTitle="Something went wrong loading this page">
              <ClientPageGuard>
                <FeatureRouteGuard>
                  <Outlet />
                </FeatureRouteGuard>
              </ClientPageGuard>
            </ErrorBoundary>
          </main>
          {copilotOn ? <AICopilot /> : null}
        </div>
      </AssetSelectionProvider>
    </AccelUnitProvider>
  );
}
