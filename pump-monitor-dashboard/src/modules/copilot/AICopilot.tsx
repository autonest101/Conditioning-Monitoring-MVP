import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import {
  Brain,
  ChevronRight,
  ChevronLeft,
  Send,
  Loader2,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { supabase } from "../../lib/supabaseClient";
import { applyTenantFilter, getEffectiveTenantId } from "../../lib/tenant";
import {
  edgeFunctionUrl,
  supabaseAnonKeyPublic,
} from "../../lib/supabaseClient";

const UNASSIGNED_TENANT = "00000000-0000-0000-0000-000000000000";

type ChatMessage = { role: "user" | "ai"; text: string };

export function AICopilot() {
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const pumpIdFromRoute = useMemo(() => {
    if (location.pathname === "/pumps") {
      return searchParams.get("id")?.trim() ?? "";
    }
    if (location.pathname.startsWith("/insights")) {
      return searchParams.get("asset")?.trim() ?? "";
    }
    return "";
  }, [location.pathname, searchParams]);

  const [pumpLabel, setPumpLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !pumpIdFromRoute) {
      setPumpLabel(null);
      return;
    }
    let cancelled = false;
    const pq = applyTenantFilter(
      supabase.from("pumps").select("name").eq("id", pumpIdFromRoute)
    );
    void pq
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setPumpLabel(data?.name?.trim() ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [pumpIdFromRoute]);

  const send = useCallback(async () => {
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    setFetchError(null);
    setSending(true);

    const pump_id = pumpIdFromRoute;
    if (!pump_id) {
      setFetchError(
        "Open Asset Details or AI Insights with an asset selected to scope Copilot."
      );
      setSending(false);
      return;
    }

    try {
      let readings: unknown[] = [];
      let features: unknown = null;
      let insights: unknown = null;
      let alerts: unknown[] = [];
      if (supabase) {
        const featuresQ = applyTenantFilter(
          supabase
            .from("pump_features")
            .select("*")
            .eq("pump_id", pump_id)
            .order("created_at", { ascending: false })
            .limit(1)
        ).maybeSingle();

        const insightsQ = applyTenantFilter(
          supabase
            .from("pump_insights")
            .select("*")
            .eq("pump_id", pump_id)
            .order("generated_at", { ascending: false })
            .limit(1)
        ).maybeSingle();

        const alertsQ = applyTenantFilter(
          supabase
            .from("alerts")
            .select("*")
            .eq("pump_id", pump_id)
            .eq("status", "OPEN")
            .order("created_at", { ascending: false })
            .limit(50)
        );

        const [readRes, featRes, insRes, alertRes] = await Promise.all([
          applyTenantFilter(
            supabase
              .from("pump_readings")
              .select("*")
              .eq("pump_id", pump_id)
              .order("created_at", { ascending: false })
              .limit(50)
          ),
          featuresQ,
          insightsQ,
          alertsQ,
        ]);

        readings = readRes.data ?? [];
        features = featRes.data ?? null;
        insights = insRes.data ?? null;
        alerts = alertRes.data ?? [];
      }

      const url = edgeFunctionUrl("ai-copilot");
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };

      if (supabase) {
        const { data: sessWrap } = await supabase.auth.getSession();
        const access = sessWrap.session?.access_token;
        if (access) {
          headers.Authorization = `Bearer ${access}`;
        } else if (supabaseAnonKeyPublic) {
          headers.Authorization = `Bearer ${supabaseAnonKeyPublic}`;
        }
      } else if (supabaseAnonKeyPublic) {
        headers.Authorization = `Bearer ${supabaseAnonKeyPublic}`;
      }
      if (supabaseAnonKeyPublic) {
        headers.apikey = supabaseAnonKeyPublic;
      }

      const rawTid = getEffectiveTenantId();
      const tenant_id =
        rawTid && rawTid !== UNASSIGNED_TENANT ? rawTid : "";

      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          pump_id,
          tenant_id,
          question: trimmed,
          context: {
            last_50_readings: readings,
            latest_features: features,
            latest_insights: insights,
            open_alerts: alerts,
          },
        }),
      });

      let answer = "No response.";
      try {
        const data = (await res.json()) as { answer?: string; error?: string };
        if (!res.ok) {
          answer = data.error ?? `Request failed (${res.status})`;
        } else {
          answer = data.answer ?? JSON.stringify(data);
        }
      } catch {
        answer = res.ok ? "Invalid response from server." : `Error ${res.status}`;
      }

      setMessages((prev) => [
        ...prev,
        { role: "user", text: trimmed },
        { role: "ai", text: answer },
      ]);
      setInput("");
    } catch (e) {
      setFetchError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setSending(false);
    }
  }, [input, pumpIdFromRoute, sending]);

  useEffect(() => {
    if (!isExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        void send();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isExpanded, send]);

  return (
    <>
      <div
        className={cn(
          "fixed right-0 top-0 h-screen z-50 transition-all duration-300 ease-out",
          isExpanded ? "w-96" : "w-14"
        )}
      >
        <div
          className={cn(
            "h-full glass-strong border-l flex flex-col",
            isExpanded ? "rounded-l-2xl" : "rounded-l-xl"
          )}
        >
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="absolute -left-3 top-1/2 -translate-y-1/2 z-10 rounded-full bg-primary p-1.5 text-primary-foreground shadow-lg hover:bg-primary/90 transition-colors"
          >
            {isExpanded ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>

          {!isExpanded ? (
            <div className="flex flex-col items-center py-4 gap-4">
              <div className="rounded-xl bg-primary/20 p-2 pulse-ring">
                <Brain className="h-5 w-5 text-primary" />
              </div>
              <div className="writing-mode-vertical text-xs font-medium text-muted-foreground rotate-180">
                AI Copilot
              </div>
            </div>
          ) : (
            <div className="flex flex-col h-full overflow-hidden">
              <div className="p-4 border-b flex items-center gap-3 shrink-0">
                <div className="rounded-xl bg-primary/20 p-2">
                  <Brain className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold">AI Copilot</h3>
                  <p className="text-xs text-muted-foreground truncate">
                    {pumpIdFromRoute
                      ? `Pump: ${pumpLabel ?? pumpIdFromRoute}`
                      : "Open Asset Details or Insights with an asset"}
                  </p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 no-scrollbar">
                {messages.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Ask about this pump&apos;s condition, alerts, or maintenance.
                  </p>
                )}
                {messages.map((m, i) => (
                  <div
                    key={i}
                    className={cn(
                      "rounded-lg px-3 py-2 text-sm",
                      m.role === "user"
                        ? "bg-primary/15 ml-4"
                        : "bg-muted/60 mr-4"
                    )}
                  >
                    <span className="text-[10px] uppercase text-muted-foreground block mb-1">
                      {m.role === "user" ? "You" : "Assistant"}
                    </span>
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                  </div>
                ))}
              </div>

              {fetchError && (
                <p className="px-4 text-xs text-destructive">{fetchError}</p>
              )}

              <div className="p-4 border-t space-y-2 shrink-0">
                <div className="flex gap-2">
                  <Input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask a question..."
                    disabled={sending}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    size="icon"
                    onClick={() => void send()}
                    disabled={sending || !input.trim()}
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                {!supabaseAnonKeyPublic && (
                  <p className="text-[10px] text-muted-foreground">
                    Set VITE_SUPABASE_ANON_KEY for authenticated Edge calls.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        .writing-mode-vertical {
          writing-mode: vertical-rl;
          text-orientation: mixed;
        }
      `}</style>
    </>
  );
}
