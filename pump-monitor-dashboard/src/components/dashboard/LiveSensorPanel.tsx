import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Badge } from "../ui/badge";
import type { ModuleTelemetry } from "../../types/telemetry";
import { fmtDecimal2 } from "../../lib/formatDisplay";

type LiveSensorPanelProps = {
  telemetry: ModuleTelemetry | null;
  pumpName?: string;
  loading?: boolean;
  error?: string | null;
};

/** Presentational — data owner is the parent (PumpDetails). */
export function LiveSensorPanel({ telemetry, pumpName, loading, error }: LiveSensorPanelProps) {
  if (loading) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Live sensor telemetry</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Loading module_telemetry…</p>
        </CardContent>
      </Card>
    );
  }
  if (error) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-xs text-destructive">{error}</p>
        </CardContent>
      </Card>
    );
  }
  if (!telemetry) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Live sensor telemetry</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">No module_telemetry yet for this asset.</p>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          Live sensor telemetry
          <Badge variant="success" className="text-[10px]">LIVE</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-3 gap-3 text-sm">
        <div>
          <p className="text-xs text-muted-foreground">Asset</p>
          <p className="font-medium">{pumpName ?? telemetry.pumpRef ?? "—"}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">ax mean</p>
          <p className="font-medium">{fmtDecimal2(telemetry.axMeanG)} g</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">ay mean</p>
          <p className="font-medium">{fmtDecimal2(telemetry.ayMeanG)} g</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">az mean</p>
          <p className="font-medium">{fmtDecimal2(telemetry.azMeanG)} g</p>
        </div>
      </CardContent>
    </Card>
  );
}
