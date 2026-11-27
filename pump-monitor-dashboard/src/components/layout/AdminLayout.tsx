import { NavLink, Outlet } from "react-router-dom";
import { Settings, LogOut } from "lucide-react";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { useAuth } from "../../context/AuthContext";

export function AdminLayout() {
  const { signOut, displayName, tenantName } = useAuth();

  return (
    <div className="min-h-screen flex bg-background">
      <aside className="w-56 shrink-0 border-r bg-card/80 flex flex-col">
        <div className="p-4 border-b">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Platform admin
          </p>
          <p className="text-sm font-medium truncate mt-1">{displayName ?? "Admin"}</p>
          {tenantName ? (
            <p className="text-xs text-muted-foreground truncate">{tenantName}</p>
          ) : null}
        </div>
        <nav className="flex-1 p-3 space-y-1">
          <NavLink
            to="/admin/settings"
            className={({ isActive }) =>
              cn(
                "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )
            }
          >
            <Settings className="h-4 w-4" />
            Admin settings
          </NavLink>
        </nav>
        <div className="p-3 border-t">
          <Button variant="outline" size="sm" className="w-full gap-2" onClick={() => void signOut()}>
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
