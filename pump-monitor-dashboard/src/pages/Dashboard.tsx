import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Header } from "../components/layout/Header";
import { Card, CardContent } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Badge } from "../components/ui/badge";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter } from "../lib/tenant";
import { ALERT_LIST_COLUMNS } from "../lib/supabaseColumns";
import {
  countSummaryTelemetry,
  countValidSummariesForPump,
  getLatestTelemetryForPumps,
} from "../services/supabase/moduleTelemetry";
import type { ModuleTelemetry } from "../types/telemetry";
import {
  freshnessBadgeVariant,
  freshnessFromReceivedAt,
  freshnessLabel,
  formatRelativeAge,
} from "../lib/telemetryStatus";
import { isValidVibrationSummary } from "../utils/signalProcessing";
import { useAuth } from "../context/AuthContext";
import { PAGE_COPY } from "../config/branding";
import { LABELS } from "../lib/domainLabels";
import { formatAccel } from "../lib/units";
import { useAccelUnit } from "../context/AccelUnitContext";
import { AssetHierarchySelectors } from "../components/shared/AssetHierarchySelectors";
import { useAssetSelection } from "../context/AssetSelectionContext";
import { assessmentLabel, evaluateBaseline } from "../lib/baselineReadiness";
import { buildActionItems, type ActionItem } from "../lib/actionCentre";
import { formatDubaiDateTime } from "../lib/datetime";

type AlertRow = {
  id: string;
  pump_id: string | null;
  severity: string | null;
  message: string | null;
  status: string | null;
  created_at: string;
};

export function Dashboard() {
  const navigate = useNavigate();
  const { tenantName } = useAuth();
  const { unit } = useAccelUnit();
  const { fleets, assets, sensors, selection, setAssetId } = useAssetSelection();
  const [liveByPump, setLiveByPump] = useState<Map<string, ModuleTelemetry>>(new Map());
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [meas24, setMeas24] = useState({ total: 0, valid: 0, invalid: 0 });
  const [validByPump, setValidByPump] = useState<Map<string, { valid: number; firstAt: string | null }>>(
    new Map()
  );
  const [refreshAt, setRefreshAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filterFleet = selection.fleetId;
  const summaryAssets = useMemo(() => {
    if (!filterFleet) return assets;
    return assets.filter((a) => a.fleetId === filterFleet);
  }, [assets, filterFleet]);

  useEffect(() => {
    const ids = assets.map((a) => a.id);
    if (ids.length === 0) return;
    let cancelled = false;
    void (async () => {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const [live, counts, alertRes] = await Promise.all([
        getLatestTelemetryForPumps(ids),
        countSummaryTelemetry({ sinceIso: since, pumpIds: ids }),
        supabase
          ? applyTenantFilter(
              supabase
                .from("alerts")
                .select(ALERT_LIST_COLUMNS)
                .in("pump_id", ids)
                .order("created_at", { ascending: false })
                .limit(5)
            )
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (cancelled) return;
      setLiveByPump(live.data);
      setMeas24({ total: counts.total, valid: counts.valid, invalid: counts.invalid });
      if (counts.error) setError(counts.error);
      setAlerts((alertRes.data ?? []) as AlertRow[]);
      setRefreshAt(new Date().toISOString());
      const map = new Map<string, { valid: number; firstAt: string | null }>();
      await Promise.all(
        ids.slice(0, 40).map(async (id) => {
          const c = await countValidSummariesForPump(id);
          map.set(id, { valid: c.valid, firstAt: c.firstAt });
        })
      );
      if (!cancelled) setValidByPump(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [assets]);

  const recentAssets = [...liveByPump.entries()].filter(
    ([id, t]) =>
      assets.some((a) => a.id === id) && freshnessFromReceivedAt(t.capturedAt) === "RECENTLY_REPORTING"
  ).length;
  const openAlerts = alerts.filter((a) => (a.status ?? "").toUpperCase() === "OPEN").length;
  const assessmentCounts = useMemo(() => {
    let learning = 0;
    let notAssessed = 0;
    for (const a of assets) {
      const v = validByPump.get(a.id)?.valid ?? 0;
      const b = evaluateBaseline({ validCount: v });
      if (b.state === "NOT_ASSESSED") notAssessed += 1;
      else learning += 1;
    }
    return { learning, notAssessed };
  }, [assets, validByPump]);

  const actions: ActionItem[] = useMemo(() => {
    const out: ActionItem[] = [];
    for (const a of summaryAssets) {
      const live = liveByPump.get(a.id) ?? null;
      const specsComplete = Boolean(a.model && a.ratedPowerKw != null && a.ratedRpm != null);
      const counts = validByPump.get(a.id);
      const baseline = evaluateBaseline({
        validCount: counts?.valid ?? 0,
        firstValidAt: counts?.firstAt,
        specsComplete,
      });
      out.push(
        ...buildActionItems({
          assetId: a.id,
          assetName: a.name,
          freshness: freshnessFromReceivedAt(live?.capturedAt),
          lastReceivedAt: live?.capturedAt ? formatDubaiDateTime(live.capturedAt) : null,
          batteryPct: live?.batteryPct,
          batteryValid: live?.batteryValid,
          specsComplete,
          baseline,
        })
      );
    }
    return out.sort((x, y) => x.priority - y.priority).slice(0, 8);
  }, [summaryAssets, liveByPump, validByPump]);

  return (
    <div>
      <Header
        title={PAGE_COPY.overview.title}
        subtitle={PAGE_COPY.overview.subtitle}
        extra={
          <p className="hidden lg:block text-[11px] text-muted-foreground mr-2">
            Dashboard refresh {formatDubaiDateTime(refreshAt)}
          </p>
        }
      />
      <div className="p-4 space-y-3">
        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{LABELS.organization}</p>
            <p className="text-sm font-semibold">{tenantName?.trim() || "Organization"}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
          <Kpi title="Monitored assets" value={String(assets.length)} />
          <Kpi
            title="Measurements — 24 h"
            value={String(meas24.total)}
            hint={`Valid ${meas24.valid} · Invalid ${meas24.invalid} · received`}
          />
          <Kpi
            title="Monitoring availability"
            value={`${recentAssets}/${assets.length}`}
            hint="Recent received data"
          />
          <Kpi
            title="Condition assessment"
            value={`${assessmentCounts.learning} learning`}
            hint={`${assessmentCounts.notAssessed} not assessed`}
          />
          <Kpi title="Open alerts" value={String(openAlerts)} />
        </div>

        <div className="grid gap-3 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardContent className="p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">Asset condition summary</p>
                <AssetHierarchySelectors showAllGroups requireAsset={false} showAllAssets={false} />
              </div>
              <p className="text-[10px] text-muted-foreground">
                Filter applies to this table only. Organization KPIs remain tenant-wide.
              </p>
              {summaryAssets.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">No assets in this group.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-muted-foreground text-left">
                      <tr>
                        <th className="py-1 pr-2">{LABELS.assetGroup}</th>
                        <th className="py-1 pr-2">Asset</th>
                        <th className="py-1 pr-2">Assessment</th>
                        <th className="py-1 pr-2">Monitoring</th>
                        <th className="py-1 pr-2">RMS</th>
                        <th className="py-1 pr-2">Peak</th>
                        <th className="py-1 pr-2">Received</th>
                        <th className="py-1" />
                      </tr>
                    </thead>
                    <tbody>
                      {summaryAssets.map((a) => {
                        const live = liveByPump.get(a.id);
                        const f = freshnessFromReceivedAt(live?.capturedAt);
                        const vibOk = isValidVibrationSummary(
                          live?.vibrationRmsG,
                          live?.peakG,
                          live?.sensorStatus
                        );
                        const b = evaluateBaseline({ validCount: validByPump.get(a.id)?.valid ?? 0 });
                        const sensorCount = sensors.filter((s) => s.pumpId === a.id).length;
                        return (
                          <tr key={a.id} className="border-t">
                            <td className="py-1.5 pr-2">
                              {fleets.find((fl) => fl.id === a.fleetId)?.name ?? "—"}
                            </td>
                            <td className="py-1.5 pr-2 font-medium">{a.name}</td>
                            <td className="py-1.5 pr-2">{assessmentLabel(b.state)}</td>
                            <td className="py-1.5 pr-2">
                              <Badge variant={freshnessBadgeVariant(f)} className="text-[10px]">
                                {freshnessLabel(f)}
                              </Badge>
                              <span className="ml-1 text-muted-foreground">
                                {sensorCount || 1} sensor{sensorCount > 1 ? "s" : ""}
                              </span>
                            </td>
                            <td className="py-1.5 pr-2">
                              {vibOk ? formatAccel(live?.vibrationRmsG, unit) : "Not available"}
                            </td>
                            <td className="py-1.5 pr-2">
                              {vibOk ? formatAccel(live?.peakG, unit) : "Not available"}
                            </td>
                            <td className="py-1.5 pr-2 text-muted-foreground">
                              {live?.capturedAt
                                ? `${formatRelativeAge(live.capturedAt)}`
                                : "Awaiting"}
                            </td>
                            <td className="py-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => {
                                  setAssetId(a.id);
                                  navigate(`/pumps?id=${a.id}`);
                                }}
                              >
                                Details
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="space-y-3">
            <Card>
              <CardContent className="p-3 space-y-2">
                <p className="text-sm font-semibold">Action Centre</p>
                {actions.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No prioritized observations.</p>
                ) : (
                  actions.map((item) => (
                    <div key={item.id} className="rounded-md border p-2 text-xs space-y-0.5">
                      <p className="font-medium">
                        P{item.priority} · {item.assetName} · {item.category}
                      </p>
                      <p>{item.finding}</p>
                      <p className="text-muted-foreground">{item.action}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">Recent alerts</p>
                  <Button variant="link" className="h-auto p-0 text-xs" onClick={() => navigate("/alerts")}>
                    View all
                  </Button>
                </div>
                {alerts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No recorded alerts. Automated condition alerting is not yet active. Zero alerts does not
                    mean equipment is healthy.
                  </p>
                ) : (
                  alerts.map((a) => (
                    <p key={a.id} className="text-xs border-b pb-1">
                      {a.message ?? "—"} · {formatDubaiDateTime(a.created_at)}
                    </p>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

function Kpi({ title, value, hint }: { title: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-3">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{title}</p>
        <p className="text-xl font-semibold leading-tight mt-0.5">{value}</p>
        {hint ? <p className="text-[10px] text-muted-foreground mt-0.5">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}
