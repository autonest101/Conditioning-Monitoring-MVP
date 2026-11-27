import { Bell, Moon, Sun, User } from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { applyTenantFilter } from "../../lib/tenant";
import { useNavigate } from "react-router-dom";
import { useAuthOptional } from "../../context/AuthContext";

interface HeaderProps {
  title: string;
  subtitle?: string;
}

export function Header({ title, subtitle }: HeaderProps) {
  const auth = useAuthOptional();
  const tenantName = auth?.tenantName;
  const displayName = auth?.displayName;
  const [alertCount, setAlertCount] = useState(0);
  const [dark, setDark] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const saved = localStorage.getItem("theme");
    const preferDark =
      saved === "dark" ||
      (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", preferDark);
    setDark(preferDark);
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadAlertCount = async () => {
      if (!supabase) {
        if (isMounted) setAlertCount(0);
        return;
      }

      const q = applyTenantFilter(
        supabase
          .from("alerts")
          .select("*", { count: "exact", head: true })
          .eq("status", "OPEN")
      );
      const { count } = await q;

      if (isMounted) {
        setAlertCount(count ?? 0);
      }
    };

    void loadAlertCount();

    if (!supabase) {
      return () => {
        isMounted = false;
      };
    }

    const client = supabase;
    const channel = client
      .channel("header:alerts-count")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "alerts" },
        () => {
          void loadAlertCount();
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      void client.removeChannel(channel);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-background/95 px-6 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {(subtitle ?? tenantName ?? displayName) && (
          <p className="text-sm text-muted-foreground">
            {subtitle ?? tenantName ?? displayName}
          </p>
        )}
      </div>

      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          title="Toggle theme"
          onClick={() => {
            const next = !dark;
            setDark(next);
            document.documentElement.classList.toggle("dark", next);
            localStorage.setItem("theme", next ? "dark" : "light");
          }}
        >
          {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label="Open alerts"
          title="Alerts"
          onClick={() => navigate("/alerts")}
        >
          <Bell className="h-5 w-5" />
          {alertCount > 0 && (
            <Badge
              variant="destructive"
              className="absolute -right-1 -top-1 h-5 w-5 rounded-full p-0 text-xs flex items-center justify-center"
            >
              {alertCount}
            </Badge>
          )}
        </Button>

        <Button variant="ghost" size="icon">
          <User className="h-5 w-5" />
        </Button>
      </div>
    </header>
  );
}
