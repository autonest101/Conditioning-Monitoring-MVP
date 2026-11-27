import { Badge } from "../ui/badge";
import type { ModuleTelemetry, RecordQuality, SignalWindowMeta } from "../../types/telemetry";
import {
  formatRelativeAge,
  freshnessBadgeVariant,
  freshnessFromReceivedAt,
  freshnessLabel,
} from "../../lib/telemetryStatus";
import { formatDubaiDateTime } from "../../lib/datetime";
import { fmtDecimal2, fmtWhole } from "../../lib/formatDisplay";
import { cn } from "../../lib/utils";

type LinkedModule = {
  id: string;
  name: string | null;
  hub_id: string | null;
  pump_id: string | null;
  status?: string | null;
  battery_level?: number | null;
  last_seen?: string | null;
  hardware_mac?: string | null;
  module_code?: string | null;
};

type HardwareStatusProps = {
  telemetry: ModuleTelemetry | null;
  module: LinkedModule | null;
  lastRaw: SignalWindowMeta | null;
};

export function HardwareStatus({ telemetry, module, lastRaw }: HardwareStatusProps) {
  const freshness = freshnessFromReceivedAt(telemetry?.capturedAt);
  const battery =
    telemetry?.batteryValid === false
      ? "—"
      : telemetry?.batteryPct != null
        ? `${fmtWhole(telemetry.batteryPct)}%`
        : module?.battery_level != null
          ? `${fmtWhole(module.battery_level)}%`
          : "—";
  const quality: RecordQuality | null = lastRaw?.recordQuality ?? null;

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">Sensor</span>
        <Badge variant={freshnessBadgeVariant(freshness)}>{freshnessLabel(freshness)}</Badge>
        <span className="text-muted-foreground truncate">
          {module?.name ?? module?.module_code ?? telemetry?.moduleRef ?? "—"}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <p className="text-muted-foreground">Battery</p>
          <p className="font-medium">
            {battery}
            {telemetry?.batteryV != null ? ` · ${fmtDecimal2(telemetry.batteryV)} V` : ""}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">RSSI</p>
          <p className="font-medium">
            {telemetry?.rfRssiDbm != null ? `${telemetry.rfRssiDbm} dBm` : "—"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Sensor status</p>
          <p className="font-medium font-mono">{telemetry?.sensorStatus ?? "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Last telemetry</p>
          <p className="font-medium">{formatDubaiDateTime(telemetry?.capturedAt)}</p>
          <p className="text-[10px] text-muted-foreground">{formatRelativeAge(telemetry?.capturedAt)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Last RAW</p>
          <p className="font-medium">{formatRelativeAge(lastRaw?.capturedAt)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">RAW quality</p>
          <p className="font-medium">{quality ?? "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Temperature</p>
          <p className="font-medium">Not Available</p>
        </div>
      </div>

      <details className="rounded-lg border px-3 py-2">
        <summary className={cn("cursor-pointer text-xs font-medium text-muted-foreground")}>
          Diagnostics
        </summary>
        <dl className="mt-2 grid grid-cols-1 gap-1 text-[11px] font-mono text-muted-foreground">
          <div>sensor_id: {module?.id ?? telemetry?.moduleId ?? "—"}</div>
          <div>sensor_ref: {telemetry?.moduleRef ?? "—"}</div>
          <div>rf_channel: {telemetry?.rfChannel ?? "—"}</div>
          <div>sequence_no: {telemetry?.sequenceNo ?? "—"}</div>
          <div>ingest_source: {telemetry?.ingestSource ?? "—"}</div>
        </dl>
      </details>
    </div>
  );
}

export default HardwareStatus;
