import { Bell, Moon, Sun } from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { applyTenantFilter } from "../../lib/tenant";
import { useNavigate } from "react-router-dom";
import { UserProfileMenu } from "./UserProfileMenu";

interface HeaderProps {
  title: string;
  subtitle?: string;
  extra?: React.ReactNode;
}

export function Header({ title, subtitle, extra }: HeaderProps) {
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
        supabase.from("alerts").select("*", { count: "exact", head: true }).eq("status", "OPEN")
      );
      const { count } = await q;
      if (isMounted) setAlertCount(count ?? 0);
    };
    void loadAlertCount();
    if (!supabase) return () => { isMounted = false; };
    const client = supabase;
    const channel = client
      .channel("header:alerts-count")
      .on("postgres_changes", { event: "*", schema: "public", table: "alerts" }, () => {
        void loadAlertCount();
      })
      .subscribe();
    return () => {
      isMounted = false;
      void client.removeChannel(channel);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-5 backdrop-blur">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold leading-tight">{title}</h1>
        {subtitle ? <p className="text-xs text-muted-foreground truncate">{subtitle}</p> : null}
      </div>
      <div className="flex items-center gap-2">
        {extra}
        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          onClick={() => {
            const next = !dark;
            setDark(next);
            document.documentElement.classList.toggle("dark", next);
            localStorage.setItem("theme", next ? "dark" : "light");
          }}
        >
          {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label="Open alerts"
          onClick={() => navigate("/alerts")}
        >
          <Bell className="h-4 w-4" />
          {alertCount > 0 && (
            <Badge
              variant="destructive"
              className="absolute -right-1 -top-1 h-4 min-w-4 rounded-full p-0 text-[10px] flex items-center justify-center"
            >
              {alertCount}
            </Badge>
          )}
        </Button>
        <UserProfileMenu />
      </div>
    </header>
  );
}
