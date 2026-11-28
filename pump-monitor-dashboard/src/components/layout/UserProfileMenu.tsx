import { useMemo, useState } from "react";
import { LogOut, User } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Button } from "../ui/button";
import { useAccelUnit } from "../../context/AccelUnitContext";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function UserProfileMenu() {
  const { displayName, user, signOut, role } = useAuth();
  const { unit, setUnit } = useAccelUnit();
  const [open, setOpen] = useState(false);
  const label = useMemo(() => {
    const n = displayName?.trim();
    if (n) return n;
    const email = user?.email?.trim();
    if (email) return email.split("@")[0] ?? email;
    return "Signed in";
  }, [displayName, user?.email]);

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="sm"
        className="gap-2"
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold">
          {initials(label)}
        </span>
        <span className="hidden max-w-[140px] truncate text-sm sm:inline">{label}</span>
        <User className="h-3.5 w-3.5 sm:hidden" />
      </Button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 mt-1 w-64 rounded-lg border bg-popover p-2 text-sm shadow-md z-50"
        >
          <p className="px-2 py-1 font-medium break-words">{label}</p>
          <p className="px-2 pb-1 text-xs text-muted-foreground break-all">{user?.email ?? ""}</p>
          <p className="px-2 pb-2 text-[10px] uppercase tracking-wide text-muted-foreground">
            {role === "admin" ? "Administrator" : "Client"}
          </p>
          <div className="px-2 py-1 flex items-center justify-between gap-2">
            <span className="text-xs">Acceleration</span>
            <div className="flex rounded-md border">
              <button
                type="button"
                className={`px-2 py-0.5 text-xs ${unit === "mg" ? "bg-primary text-primary-foreground" : ""}`}
                onClick={() => setUnit("mg")}
              >
                mg
              </button>
              <button
                type="button"
                className={`px-2 py-0.5 text-xs ${unit === "g" ? "bg-primary text-primary-foreground" : ""}`}
                onClick={() => setUnit("g")}
              >
                g
              </button>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 w-full justify-start gap-2"
            onClick={() => {
              setOpen(false);
              void signOut();
            }}
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>
      ) : null}
    </div>
  );
}
