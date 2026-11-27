import { useEffect, useMemo, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Header } from "../components/layout/Header";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Badge } from "../components/ui/badge";
import { Progress } from "../components/ui/progress";
import { RiskTimeline } from "../modules/timeline/RiskTimeline";
import { FleetSelector } from "../components/dashboard/FleetSelector";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter } from "../lib/tenant";
import { PUMP_LIST_COLUMNS } from "../lib/supabaseColumns";
import type { EnhancedInsight } from "../types";
import {
  fetchFleetsForTenant,
  type FleetOption,
} from "../services/supabase/fleets";
import {
  emptyInsightsSectionData,
  fetchInsightsDataBundle,
  type CostImpactView,
  type InsightsPageSectionData,
  type PumpFeaturesLatest,
} from "../services/supabase/insightsPageData";
import type { Pump } from "../types";
import {
  Brain,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CheckCircle,
  Circle,
  DollarSign,
  TrendingUp,
  BarChart3,
  Shield,
  Cpu,
  Lightbulb,
  Target,
  Scale,
} from "lucide-react";
import { cn } from "../lib/utils";
import { Skeleton } from "../components/ui/skeleton";
import { useAuth } from "../context/AuthContext";
import { resolveNavRoutePath } from "../lib/navRoutes";

type PumpRow = {
  id: string;
  name: string | null;
  location: string | null;
  model: string | null;
  install_date: string | null;
  last_maintenance: string | null;
  status: string | null;
  fleet_id?: string | null;
};

function mapPumpRow(p: PumpRow): Pump {
  return {
    id: p.id,
    name: p.name ?? p.id,
    location: p.location ?? "Unknown location",
    model: p.model ?? "Unknown model",
    installDate: p.install_date ?? new Date().toISOString(),
    lastMaintenance: p.last_maintenance ?? new Date().toISOString(),
    status:
      p.status?.toLowerCase() === "critical"
        ? "Critical"
        : p.status?.toLowerCase() === "warning"
          ? "Warning"
          : "Normal",
    fleetId: p.fleet_id ?? null,
  };
}

function ReasoningPanel({
  reasoning,
}: {
  reasoning: EnhancedInsight["reasoning"] | null;
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  if (!reasoning) {
    return (
      <Card className="glass border-dashed">
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          No reasoning narrative available yet. It will appear when the model publishes structured
          reasoning for this asset.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass">
      <CardHeader className="pb-2">
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="flex items-center justify-between w-full"
        >
          <CardTitle className="text-base flex items-center gap-2">
            <Brain className="h-4 w-4 text-primary" />
            AI Reasoning
          </CardTitle>
          {isExpanded ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </button>
      </CardHeader>

      <CardContent className={cn("space-y-4", !isExpanded && "hidden")}>
        <div className="p-4 rounded-xl bg-primary/5 border border-primary/10">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium">Conclusion</span>
            <Badge variant="outline" className="gap-1">
              <Target className="h-3 w-3" />
              {reasoning.confidence}% confidence
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">{reasoning.conclusion}</p>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium flex items-center gap-2">
            <Scale className="h-4 w-4 text-primary" />
            Contributing Factors
          </p>
          {reasoning.factors.length === 0 ? (
            <p className="text-xs text-muted-foreground">No factors in reasoning_payload.</p>
          ) : null}
          {reasoning.factors.map((factor, i) => (
            <div key={i} className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{factor.factor}</span>
                <Badge
                  variant={
                    factor.contribution === "negative"
                      ? "destructive"
                      : factor.contribution === "positive"
                        ? "default"
                        : "secondary"
                  }
                  className="text-[10px]"
                >
                  {factor.contribution}
                </Badge>
              </div>
              <Progress
                value={
                  Number.isFinite(factor.weight)
                    ? Math.min(100, Math.max(0, factor.weight * 100))
                    : 0
                }
                className="h-1.5"
                indicatorClassName={cn(
                  factor.contribution === "negative" && "bg-destructive",
                  factor.contribution === "positive" && "bg-success",
                  factor.contribution === "neutral" && "bg-muted-foreground"
                )}
              />
              <p className="text-xs text-muted-foreground">{factor.evidence}</p>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-warning" />
            Alternative Hypotheses
          </p>
          {reasoning.alternativeHypotheses.length === 0 ? (
            <p className="text-xs text-muted-foreground">No hypotheses in reasoning_payload.</p>
          ) : null}
          {reasoning.alternativeHypotheses.map((alt, i) => (
            <div
              key={i}
              className="flex items-center justify-between p-3 rounded-lg bg-muted/30"
            >
              <div>
                <p className="text-sm">{alt.hypothesis}</p>
                <p className="text-xs text-muted-foreground">{alt.reason}</p>
              </div>
              <span className="text-sm font-medium text-muted-foreground">
                {alt.probability}%
              </span>
            </div>
          ))}
        </div>
      </CardContent>

      {!isExpanded && (
        <CardContent className="pt-0">
          <p className="text-sm text-muted-foreground line-clamp-2">
            {reasoning.conclusion}
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsExpanded(true)}
            className="mt-2 text-xs"
          >
            Show full reasoning
          </Button>
        </CardContent>
      )}
    </Card>
  );
}

function MitigationChecklist({
  checklist,
}: {
  checklist: EnhancedInsight["mitigationChecklist"];
}) {
  const [items, setItems] = useState(checklist);

  useEffect(() => {
    setItems(checklist);
  }, [checklist]);

  const toggleItem = (index: number) => {
    setItems((prev) =>
      prev.map((item, i) =>
        i === index ? { ...item, completed: !item.completed } : item
      )
    );
  };

  const completedCount = items.filter((i) => i.completed).length;
  const progress = items.length > 0 ? (completedCount / items.length) * 100 : 0;

  return (
    <Card className="glass">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <CheckCircle className="h-4 w-4 text-success" />
            Mitigation Checklist
          </CardTitle>
          <span className="text-xs text-muted-foreground">
            {completedCount}/{items.length} completed
          </span>
        </div>
        <Progress value={progress} className="h-1.5" indicatorClassName="bg-success" />
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">No mitigation items yet.</p>
        ) : null}
        <div className="space-y-2">
          {items.map((item, i) => (
            <button
              key={i}
              type="button"
              onClick={() => toggleItem(i)}
              className={cn(
                "w-full flex items-center gap-3 p-3 rounded-lg border transition-all text-left",
                item.completed
                  ? "bg-success/5 border-success/20"
                  : "hover:bg-accent/50"
              )}
            >
              {item.completed ? (
                <CheckCircle className="h-4 w-4 text-success shrink-0" />
              ) : (
                <Circle className="h-4 w-4 text-muted-foreground shrink-0" />
              )}
              <span
                className={cn(
                  "text-sm flex-1",
                  item.completed && "line-through text-muted-foreground"
                )}
              >
                {item.item}
              </span>
              <Badge
                variant={
                  item.priority === "high"
                    ? "destructive"
                    : item.priority === "medium"
                      ? "warning"
                      : "secondary"
                }
                className="text-[10px]"
              >
                {item.priority}
              </Badge>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function fmtMoneyK(v: number | null) {
  if (v == null || !Number.isFinite(v)) return "—";
  return `$${(v / 1000).toFixed(0)}K`;
}

function CostImpactCard({ costImpact }: { costImpact: CostImpactView }) {
  const { ifNoAction, withMitigation, savings } = costImpact;
  const savingsPct =
    ifNoAction != null &&
    ifNoAction > 0 &&
    savings != null &&
    Number.isFinite(savings)
      ? Math.round((savings / ifNoAction) * 100)
      : null;

  return (
    <Card className="glass gradient-border">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-success" />
          Cost Impact Analysis
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-3 gap-4 text-center">
          <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20">
            <p className="text-2xl font-bold text-destructive">{fmtMoneyK(ifNoAction)}</p>
            <p className="text-[10px] text-muted-foreground mt-1">If No Action</p>
          </div>
          <div className="p-3 rounded-xl bg-primary/10 border border-primary/20">
            <p className="text-2xl font-bold text-primary">{fmtMoneyK(withMitigation)}</p>
            <p className="text-[10px] text-muted-foreground mt-1">With Mitigation</p>
          </div>
          <div className="p-3 rounded-xl bg-success/10 border border-success/20">
            <p className="text-2xl font-bold text-success">{fmtMoneyK(savings)}</p>
            <p className="text-[10px] text-muted-foreground mt-1">Potential Savings</p>
          </div>
        </div>
        {savingsPct != null && (
          <div className="mt-4 p-3 rounded-lg bg-success/5 border border-success/10">
            <p className="text-xs text-muted-foreground">
              Taking recommended actions could save{" "}
              <span className="font-bold text-success">{savingsPct}%</span> of potential failure
              costs.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DegradationIndicator({
  stage,
}: {
  stage: EnhancedInsight["degradationStage"] | null;
}) {
  const stages = [1, 2, 3, 4];
  const stageLabels = ["Initial", "Developing", "Advanced", "Critical"];
  const stageColors = ["bg-success", "bg-warning", "bg-orange-500", "bg-destructive"];

  if (stage == null) {
    return (
      <Card className="glass">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-warning" />
            Degradation Stage
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Degradation stage not assessed yet.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-warning" />
          Degradation Stage
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-2">
          {stages.map((s, i) => (
            <div key={s} className="flex-1">
              <div
                className={cn(
                  "h-2 rounded-full transition-all",
                  s <= stage ? stageColors[s - 1] : "bg-muted"
                )}
              />
              <p
                className={cn(
                  "text-[10px] text-center mt-1",
                  s === stage ? "font-bold" : "text-muted-foreground"
                )}
              >
                {stageLabels[i]}
              </p>
            </div>
          ))}
        </div>
        <div className="mt-4 text-center">
          <p className="text-3xl font-bold">Stage {stage}</p>
          <p className="text-sm text-muted-foreground">{stageLabels[stage - 1]} Degradation</p>
        </div>
      </CardContent>
    </Card>
  );
}

function PumpFeaturesStrip({ features }: { features: PumpFeaturesLatest }) {
  if (!features) {
    return (
      <Card className="glass border-dashed">
        <CardContent className="py-6 text-sm text-muted-foreground text-center">
          No processed feature snapshot yet. Data will appear after the pipeline writes features for
          this pump.
        </CardContent>
      </Card>
    );
  }
  return (
    <Card className="glass">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Cpu className="h-4 w-4 text-primary" />
          Latest signal features
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-8 text-sm">
        <div>
          <p className="text-muted-foreground text-xs">RMS</p>
          <p className="font-semibold">{features.rms != null ? features.rms.toFixed(3) : "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Temperature</p>
          <p className="font-semibold">{features.temp != null ? `${features.temp.toFixed(1)}°C` : "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Anomaly</p>
          <p className="font-semibold">
            {features.anomaly_score != null ? features.anomaly_score.toFixed(1) : "—"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Peak freq</p>
          <p className="font-semibold">
            {features.peak_freq != null ? `${features.peak_freq.toFixed(2)} Hz` : "—"}
          </p>
        </div>
        {features.created_at && (
          <p className="text-xs text-muted-foreground self-end">
            {new Date(features.created_at).toLocaleString()}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function urgencyBadgeVariant(u: string) {
  const x = u.trim().toLowerCase();
  if (x === "immediate") return "destructive" as const;
  if (x === "urgent" || x === "soon") return "warning" as const;
  return "secondary" as const;
}

function RiskSummaryCard({
  riskSummary,
}: {
  riskSummary: InsightsPageSectionData["riskSummary"];
}) {
  return (
    <Card className="glass">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-warning" />
          Risk Summary
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-center mb-4">
          <p className="text-4xl font-bold text-destructive">
            {riskSummary.overallRiskScore == null
              ? "—"
              : Math.round(riskSummary.overallRiskScore * 10) / 10}
          </p>
          <p className="text-sm text-muted-foreground">Overall Risk Score</p>
        </div>
        <Badge
          variant={urgencyBadgeVariant(riskSummary.maintenanceUrgency || "normal")}
          className="w-full justify-center py-2"
        >
          {riskSummary.maintenanceUrgency?.trim()
            ? `${riskSummary.maintenanceUrgency} — maintenance priority`
            : "—"}
        </Badge>
        <p className="text-xs text-muted-foreground text-center mt-3">{riskSummary.summary}</p>
        <p className="text-[10px] text-muted-foreground text-center mt-2">
          Analyzed {new Date(riskSummary.analyzedAt).toLocaleString()}
        </p>
      </CardContent>
    </Card>
  );
}

function FailurePredictionCard({
  predictions,
}: {
  predictions: InsightsPageSectionData["predictions"];
}) {
  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Target className="h-4 w-4 text-primary" />
          Failure prediction
        </CardTitle>
      </CardHeader>
      <CardContent>
        {predictions.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">
            No failure predictions available yet for this asset.
          </p>
        ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {predictions.map((prediction, idx) => (
            <div
              key={`${prediction.failureType}-${idx}-${prediction.rootCause}`}
              className={cn(
                "rounded-xl border p-4 space-y-3",
                prediction.severity === "Critical"
                  ? "bg-destructive/5 border-destructive/20"
                  : prediction.severity === "High"
                    ? "bg-orange-500/5 border-orange-500/20"
                    : prediction.severity === "Medium"
                      ? "bg-warning/5 border-warning/20"
                      : "bg-muted/30 border-border"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">{prediction.failureType}</span>
                <Badge
                  variant={
                    prediction.severity === "Critical"
                      ? "destructive"
                      : prediction.severity === "High"
                        ? "destructive"
                        : prediction.severity === "Medium"
                          ? "warning"
                          : "secondary"
                  }
                >
                  {prediction.severity}
                </Badge>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Probability</span>
                  <span className="font-medium">{prediction.probability}%</span>
                </div>
                <Progress
                  value={
                    Number.isFinite(prediction.probability)
                      ? Math.min(100, Math.max(0, prediction.probability))
                      : 0
                  }
                  className="h-2"
                  indicatorClassName={cn(
                    (prediction.probability ?? 0) >= 70
                      ? "bg-destructive"
                      : (prediction.probability ?? 0) >= 50
                        ? "bg-warning"
                        : "bg-primary"
                  )}
                />
              </div>
              <p className="text-xs text-muted-foreground">{prediction.rootCause}</p>
              <div className="flex items-center justify-between text-xs pt-2 border-t">
                <span className="text-muted-foreground">TAT: {prediction.estimatedTAT}</span>
                <span className="text-warning font-medium">
                  {prediction.forecastDaysToFailure} days to failure
                </span>
              </div>
            </div>
          ))}
        </div>
        )}
      </CardContent>
    </Card>
  );
}

export function Insights() {
  const navigate = useNavigate();
  const { allowedPages } = useAuth();
  const canDeepAnalysis = useMemo(
    () =>
      allowedPages.length === 0 ||
      allowedPages.some((p) => resolveNavRoutePath(p) === "/analytics"),
    [allowedPages]
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const fleetId = searchParams.get("fleet") || "";
  const assetId = searchParams.get("asset") || "";

  const [pumps, setPumps] = useState<Pump[]>([]);
  const [fleets, setFleets] = useState<FleetOption[]>([]);
  const [pumpsLoaded, setPumpsLoaded] = useState(false);
  const [sectionData, setSectionData] = useState<InsightsPageSectionData>(() =>
    emptyInsightsSectionData()
  );
  const [featuresRow, setFeaturesRow] = useState<PumpFeaturesLatest>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Load pump/fleet lists once — do not re-fetch when switching pumps (was causing slow navigations). */
  useEffect(() => {
    let isMounted = true;
    const loadPumpsAndFleets = async () => {
      if (!supabase) {
        if (isMounted) {
          setError("Supabase is not configured.");
          setPumpsLoaded(true);
        }
        return;
      }

      const pumpsQ = applyTenantFilter(
        supabase
          .from("pumps")
          .select(PUMP_LIST_COLUMNS)
          .order("id", { ascending: true })
      );

      const [pumpsRes, fleetList] = await Promise.all([pumpsQ, fetchFleetsForTenant()]);

      if (!isMounted) return;
      if (pumpsRes.error) {
        setError(pumpsRes.error.message);
        setPumpsLoaded(true);
        return;
      }

      const mapped = ((pumpsRes.data ?? []) as PumpRow[]).map(mapPumpRow);
      setPumps(mapped);
      setFleets(fleetList);
      setPumpsLoaded(true);
    };

    void loadPumpsAndFleets();
    return () => {
      isMounted = false;
    };
  }, [setSearchParams]);

  /** Default URL to first pump once lists are ready (no asset in query). */
  useEffect(() => {
    if (!pumpsLoaded || !pumps[0]?.id || assetId) return;
    const firstPump = pumps[0];
    const fid = fleets.length > 0 ? firstPump.fleetId ?? fleets[0].id : "";
    setSearchParams({
      asset: firstPump.id,
      ...(fid ? { fleet: fid } : {}),
    });
  }, [pumpsLoaded, pumps, fleets, assetId, setSearchParams]);

  /** When URL has asset but no fleet, align fleet from pump or first fleet option. */
  useEffect(() => {
    if (pumps.length === 0 || fleets.length === 0 || !assetId || fleetId) return;
    const p = pumps.find((x) => x.id === assetId);
    const fid = p?.fleetId ?? fleets[0].id;
    setSearchParams({ asset: assetId, fleet: fid });
  }, [pumps, fleets, assetId, fleetId, setSearchParams]);

  const effectiveFleetId =
    fleetId || (fleets.length > 0 ? fleets[0].id : "");

  const fleetPumps = useMemo(() => {
    if (fleets.length === 0) return pumps;
    if (!effectiveFleetId) return pumps;
    return pumps.filter((p) => (p.fleetId ?? null) === effectiveFleetId);
  }, [pumps, fleets.length, effectiveFleetId]);

  /** Radix Select throws if value is not in items — never pass assetId until list is ready. */
  const pumpSelectValue = useMemo(() => {
    if (fleetPumps.length === 0) return undefined;
    return fleetPumps.some((p) => p.id === assetId)
      ? assetId
      : fleetPumps[0].id;
  }, [fleetPumps, assetId]);

  useEffect(() => {
    if (!assetId || fleetPumps.length === 0) return;
    if (!fleetPumps.some((p) => p.id === assetId)) {
      const next = fleetPumps[0];
      if (!next) return;
      setSearchParams({
        fleet: effectiveFleetId || "",
        asset: next.id,
      });
    }
  }, [assetId, fleetPumps, effectiveFleetId, setSearchParams]);

  useEffect(() => {
    if (!assetId) {
      setSectionData(emptyInsightsSectionData());
      setFeaturesRow(null);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const bundle = await fetchInsightsDataBundle(assetId);
        if (!active) return;
        setSectionData(bundle.sectionData);
        setFeaturesRow(bundle.features);
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : "Failed to load insights.");
        setSectionData(emptyInsightsSectionData());
        setFeaturesRow(null);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [assetId]);

  useEffect(() => {
    if (!supabase || !assetId) return;
    const client = supabase;
    const ch = client
      .channel(`insights:bundle:${assetId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "pump_insights",
          filter: `pump_id=eq.${assetId}`,
        },
        (payload) => {
          const row = payload.new as { pump_id?: string } | undefined;
          if (row?.pump_id === assetId) {
            void fetchInsightsDataBundle(assetId).then((b) => {
              setSectionData(b.sectionData);
              setFeaturesRow(b.features);
            });
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "pump_features",
          filter: `pump_id=eq.${assetId}`,
        },
        (payload) => {
          const row = (payload.new ?? payload.old) as { pump_id?: string } | undefined;
          if (row?.pump_id === assetId) {
            void fetchInsightsDataBundle(assetId).then((b) => {
              setSectionData(b.sectionData);
              setFeaturesRow(b.features);
            });
          }
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(ch);
    };
  }, [assetId]);

  const onFleetChange = (nextFleetId: string) => {
    const inFleet = pumps.filter((p) => (p.fleetId ?? null) === nextFleetId);
    const nextPump = inFleet[0]?.id ?? pumps[0]?.id ?? "";
    setSearchParams({ fleet: nextFleetId, asset: nextPump });
  };

  const onPumpChange = (pumpId: string) => {
    setSearchParams({
      fleet: effectiveFleetId || "",
      asset: pumpId,
    });
  };

  const selectedPumpName =
    fleetPumps.find((p) => p.id === assetId)?.name ??
    pumps.find((p) => p.id === assetId)?.name ??
    "";

  return (
    <div className="min-h-screen">
      <Header
        title="AI Insights"
        subtitle={
          selectedPumpName
            ? `${selectedPumpName} — risk, costs, features, and recommendations`
            : "Deep analysis and recommendations"
        }
      />

      <div className="p-6 space-y-6">
        <div className="flex flex-wrap items-center gap-4">
          {!pumpsLoaded ? (
            <>
              <Skeleton className="h-10 w-[280px]" />
              <Skeleton className="h-10 w-[280px]" />
            </>
          ) : (
            <>
              {fleets.length > 0 ? (
                <FleetSelector
                  fleets={fleets}
                  selectedFleetId={effectiveFleetId || fleets[0].id}
                  onFleetChange={onFleetChange}
                />
              ) : (
                <p className="text-xs text-muted-foreground">
                  No fleet groups found — showing all pumps. Add fleets or assign pumps to a fleet to
                  filter.
                </p>
              )}

              {fleetPumps.length === 0 ? (
                <p className="text-sm text-muted-foreground">No pumps in this fleet.</p>
              ) : pumpSelectValue ? (
                <Select value={pumpSelectValue} onValueChange={onPumpChange}>
                  <SelectTrigger className="w-[280px]">
                    <SelectValue placeholder="Select pump" />
                  </SelectTrigger>
                  <SelectContent>
                    {fleetPumps.map((pump) => (
                      <SelectItem key={pump.id} value={pump.id}>
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "h-2 w-2 rounded-full",
                              pump.status === "Normal"
                                ? "bg-success"
                                : pump.status === "Warning"
                                  ? "bg-warning"
                                  : "bg-destructive"
                            )}
                          />
                          {pump.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              {canDeepAnalysis ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  disabled={!assetId}
                  title={
                    !assetId ? "Select a pump to open Deep Analysis" : undefined
                  }
                  onClick={() => {
                    if (!assetId) return;
                    navigate(
                      `/analytics?pump_id=${encodeURIComponent(assetId)}`
                    );
                  }}
                >
                  <BarChart3 className="h-4 w-4" />
                  Deep Analysis
                </Button>
              ) : null}
            </>
          )}
        </div>

        {error && (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        )}

        {!pumpsLoaded ? (
          <div className="space-y-6 animate-pulse">
            <div className="h-48 bg-muted rounded-xl" />
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="h-64 bg-muted rounded-xl" />
              <div className="h-64 bg-muted rounded-xl" />
              <div className="h-64 bg-muted rounded-xl" />
            </div>
          </div>
        ) : !assetId ? (
          <Card className="glass">
            <CardContent className="py-12 text-center">
              <Shield className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-lg font-medium">Select a pump</p>
              <p className="text-sm text-muted-foreground">
                Choose a fleet and pump to load the risk timeline and insights.
              </p>
            </CardContent>
          </Card>
        ) : fleetPumps.length === 0 ? (
          <Card className="glass border-dashed">
            <CardContent className="py-12 text-center">
              <p className="text-lg font-medium">No pumps in this fleet</p>
              <p className="text-sm text-muted-foreground mt-2">
                Try another fleet or assign this pump to a fleet in your directory.
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="space-y-3">
              <h2 className="text-lg font-semibold tracking-tight">Risk timeline progression</h2>
              <p className="text-sm text-muted-foreground">
                Historical risk stages for this asset when timeline data is available.
              </p>
            <RiskTimeline assetId={assetId} assetLabel={selectedPumpName || undefined} />
            </div>

            {loading ? (
              <div className="space-y-6">
                <div className="grid gap-6 lg:grid-cols-3">
                  <Skeleton className="h-64 rounded-xl" />
                  <Skeleton className="h-64 rounded-xl" />
                  <Skeleton className="h-64 rounded-xl" />
                </div>
                <Skeleton className="h-48 rounded-xl" />
                <div className="grid gap-6 lg:grid-cols-2">
                  <Skeleton className="h-64 rounded-xl" />
                  <Skeleton className="h-64 rounded-xl" />
                </div>
              </div>
            ) : (
              <>
                <PumpFeaturesStrip features={featuresRow} />

                <div className="grid gap-6 lg:grid-cols-3">
                  <RiskSummaryCard riskSummary={sectionData.riskSummary} />
                  <DegradationIndicator stage={sectionData.degradationStage} />
                  <CostImpactCard costImpact={sectionData.costImpact} />
                </div>

                <FailurePredictionCard predictions={sectionData.predictions} />

                <div className="grid gap-6 lg:grid-cols-2">
                  <ReasoningPanel reasoning={sectionData.reasoning} />
                  <MitigationChecklist
                    key={assetId}
                    checklist={sectionData.mitigationChecklist}
                  />
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
