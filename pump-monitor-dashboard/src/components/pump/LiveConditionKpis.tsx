import { Badge } from "../ui/badge";
import type { ModuleTelemetry, RecordQuality } from "../../types/telemetry";
import {
  formatRelativeAge,
  freshnessBadgeVariant,
  freshnessFromReceivedAt,
  freshnessLabel,
} from "../../lib/telemetryStatus";
import { formatDubaiDateTime, dubaiTimeZoneLabel } from "../../lib/datetime";
import { fmtDecimal2, fmtWhole } from "../../lib/formatDisplay";
import { isValidVibrationSummary } from "../../utils/signalProcessing";
import { cn } from "../../lib/utils";

type LiveConditionKpisProps = {
  telemetry: ModuleTelemetry | null;
  rawQuality: RecordQuality | null;
  location?: string | null;
  model?: string | null;
  pumpName?: string | null;
  pumpCode?: string | null;
  tenantName?: string | null;
};

function Kpi({
  label,
  value,
  unit,
  stale,
}: {
  label: string;
  value: string;
  unit?: string;
  stale?: boolean;
}) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</span>
        {stale ? (
          <Badge variant="warning" className="text-[9px] px-1.5 py-0">
            STALE
          </Badge>
        ) : (
          <Badge variant="success" className="text-[9px] px-1.5 py-0">
            LAST VALID
          </Badge>
        )}
      </div>
      <p className="text-xl font-semibold leading-tight">
        {value}
        {unit ? <span className="text-xs font-normal text-muted-foreground ml-1">{unit}</span> : null}
      </p>
    </div>
  );
}

export function LiveConditionKpis({
  telemetry,
  rawQuality,
  location,
  model,
  pumpName,
  pumpCode,
  tenantName,
}: LiveConditionKpisProps) {
  const freshness = freshnessFromReceivedAt(telemetry?.capturedAt);
  const stale = freshness === "NO_RECENT_DATA" || freshness === "DELAYED";
  const vibOk = isValidVibrationSummary(
    telemetry?.vibrationRmsG,
    telemetry?.peakG,
    telemetry?.sensorStatus
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {tenantName ? (
          <div>
            <p className="text-xs text-muted-foreground">Client</p>
            <p className="font-medium">{tenantName}</p>
          </div>
        ) : null}
        <div>
          <p className="text-xs text-muted-foreground">Asset</p>
          <p className="font-medium">
            {pumpName ?? "—"}
            {pumpCode ? (
              <span className="text-muted-foreground font-mono text-xs ml-2">{pumpCode}</span>
            ) : null}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Location</p>
          <p className="font-medium">{location ?? "—"}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Model / type</p>
          <p className="font-medium">{model ?? "—"}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Connectivity</p>
          <Badge variant={freshnessBadgeVariant(freshness)} className={cn("mt-0.5")}>
            {freshnessLabel(freshness)}
          </Badge>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Received ({dubaiTimeZoneLabel()})</p>
          <p className="font-medium">{formatDubaiDateTime(telemetry?.capturedAt)}</p>
          <p className="text-[10px] text-muted-foreground">{formatRelativeAge(telemetry?.capturedAt)}</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="Vibration RMS"
          value={vibOk && telemetry?.vibrationRmsG != null ? fmtDecimal2(telemetry.vibrationRmsG) : "Not available"}
          unit="g"
          stale={stale && vibOk}
        />
        <Kpi
          label="Peak"
          value={vibOk && telemetry?.peakG != null ? fmtDecimal2(telemetry.peakG) : "Not available"}
          unit="g"
          stale={stale && vibOk}
        />
        <Kpi
          label="Battery"
          value={
            telemetry?.batteryValid === false
              ? "Not available"
              : telemetry?.batteryPct != null
                ? String(fmtWhole(telemetry.batteryPct))
                : "Not available"
          }
          unit={
            telemetry?.batteryPct != null
              ? telemetry.batteryV != null
                ? `% · ${fmtDecimal2(telemetry.batteryV)} V`
                : "%"
              : undefined
          }
          stale={stale}
        />
        <Kpi
          label="RF signal"
          value={telemetry?.rfRssiDbm != null ? String(telemetry.rfRssiDbm) : "Not available"}
          unit="dBm"
          stale={stale}
        />
        <Kpi label="Temperature" value="Not available" unit="°C" stale={false} />
        <Kpi label="Operating state" value="Unknown" stale={false} />
        <Kpi label="Diagnostic quality" value={rawQuality ?? "Not available"} stale={false} />
      </div>

      <p className="text-[11px] text-muted-foreground">
        Temperature: Not Available · Asset condition: Baseline Learning · Connectivity is a freshness
        estimate (≤10 min recent, 10–15 min delayed, &gt;15 min no recent data), not gateway proof.
        Invalid vibration zeros are omitted.
      </p>
    </div>
  );
}
