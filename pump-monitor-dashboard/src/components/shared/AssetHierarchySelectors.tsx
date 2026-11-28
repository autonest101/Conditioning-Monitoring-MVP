import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { LABELS } from "../../lib/domainLabels";
import { useAssetSelection } from "../../context/AssetSelectionContext";

const ALL = "__all__";

type Props = {
  showAllGroups?: boolean;
  showAllAssets?: boolean;
  showSensor?: boolean;
  showCapture?: boolean;
  requireAsset?: boolean;
  compact?: boolean;
};

export function AssetHierarchySelectors({
  showAllGroups = false,
  showAllAssets = false,
  showSensor = false,
  showCapture = false,
  requireAsset = true,
  compact = true,
}: Props) {
  const {
    fleets,
    assetsInFleet,
    sensorsOnAsset,
    windows,
    selection,
    setFleetId,
    setAssetId,
    setSensorId,
    setWindowId,
    loading,
    hasMultipleGroups,
  } = useAssetSelection();

  const w = compact ? "w-[200px]" : "w-[240px]";

  return (
    <div className="flex flex-wrap items-end gap-2">
      {hasMultipleGroups || showAllGroups ? (
        <Field label={LABELS.assetGroup}>
          <Select
            value={showAllGroups && !selection.fleetId ? ALL : selection.fleetId || undefined}
            onValueChange={(v) => setFleetId(v === ALL ? "" : v)}
            disabled={loading}
          >
            <SelectTrigger className={w}>
              <SelectValue placeholder={LABELS.assetGroup} />
            </SelectTrigger>
            <SelectContent>
              {showAllGroups ? <SelectItem value={ALL}>{LABELS.allAssetGroups}</SelectItem> : null}
              {fleets.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {(assetsInFleet.length > 1 || showAllAssets || requireAsset) && assetsInFleet.length > 0 ? (
        <Field label={LABELS.asset}>
          <Select
            value={showAllAssets && !selection.assetId ? ALL : selection.assetId || undefined}
            onValueChange={(v) => setAssetId(v === ALL ? "" : v)}
            disabled={loading}
          >
            <SelectTrigger className={w}>
              <SelectValue placeholder={LABELS.asset} />
            </SelectTrigger>
            <SelectContent>
              {showAllAssets ? <SelectItem value={ALL}>{LABELS.allAssets}</SelectItem> : null}
              {assetsInFleet.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : assetsInFleet.length === 1 ? (
        <p className="text-sm font-medium self-end pb-2">{assetsInFleet[0].name}</p>
      ) : null}

      {showSensor && sensorsOnAsset.length > 0 ? (
        sensorsOnAsset.length === 1 ? (
          <p className="text-xs text-muted-foreground self-end pb-2">{sensorsOnAsset[0].name}</p>
        ) : (
          <Field label="Sensor">
            <Select value={selection.sensorId || undefined} onValueChange={setSensorId} disabled={loading}>
              <SelectTrigger className={w}>
                <SelectValue placeholder="Sensor" />
              </SelectTrigger>
              <SelectContent>
                {sensorsOnAsset.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )
      ) : null}

      {showCapture ? (
        <Field label={LABELS.diagnosticCapture}>
          {windows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">No captures</p>
          ) : (
            <Select value={selection.windowId || undefined} onValueChange={setWindowId}>
              <SelectTrigger className="min-w-[240px]">
                <SelectValue placeholder={LABELS.diagnosticCapture} />
              </SelectTrigger>
              <SelectContent>
                {windows.map((wrow) => (
                  <SelectItem key={wrow.id} value={wrow.id}>
                    seq {wrow.sequenceNo ?? "—"} · {wrow.recordQuality}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      ) : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
