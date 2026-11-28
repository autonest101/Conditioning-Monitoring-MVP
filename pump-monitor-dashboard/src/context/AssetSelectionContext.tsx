import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { applyTenantFilter } from "../lib/tenant";
import { fetchFleetsForTenant, type FleetOption } from "../services/supabase/fleets";
import { listSignalWindows } from "../services/supabase/rawWaveforms";
import type { SignalWindowMeta } from "../types/telemetry";
import { useAuth } from "./AuthContext";

export type AssetOption = {
  id: string;
  name: string;
  fleetId: string | null;
  pumpCode: string | null;
  ratedPowerKw?: number | null;
  ratedRpm?: number | null;
  model?: string | null;
};

export type SensorOption = {
  id: string;
  name: string;
  pumpId: string | null;
  hubId: string | null;
  moduleCode: string | null;
};

type Selection = {
  fleetId: string;
  assetId: string;
  sensorId: string;
  windowId: string;
};

type Ctx = {
  fleets: FleetOption[];
  assets: AssetOption[];
  sensors: SensorOption[];
  windows: SignalWindowMeta[];
  selection: Selection;
  setFleetId: (id: string) => void;
  setAssetId: (id: string) => void;
  setSensorId: (id: string) => void;
  setWindowId: (id: string) => void;
  loading: boolean;
  assetsInFleet: AssetOption[];
  sensorsOnAsset: SensorOption[];
  hasMultipleGroups: boolean;
};

const C = createContext<Ctx | null>(null);
const STORE_KEY = "sentinel.assetSelection";

function readStore(): Partial<Selection> {
  try {
    const raw = sessionStorage.getItem(STORE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Selection>;
  } catch {
    return {};
  }
}

function writeStore(s: Selection) {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function AssetSelectionProvider({ children }: { children: ReactNode }) {
  const { tenantId } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [fleets, setFleets] = useState<FleetOption[]>([]);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [sensors, setSensors] = useState<SensorOption[]>([]);
  const [windows, setWindows] = useState<SignalWindowMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [fleetId, setFleetIdState] = useState("");
  const [assetId, setAssetIdState] = useState("");
  const [sensorId, setSensorIdState] = useState("");
  const [windowId, setWindowIdState] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!supabase) {
        setLoading(false);
        return;
      }
      const fleetList = await fetchFleetsForTenant();
      const pumpsRes = await applyTenantFilter(
        supabase
          .from("pumps")
          .select("id,name,fleet_id,pump_code,rated_power_kw,rated_rpm,model")
          .order("name")
      );
      let modulesRes = await applyTenantFilter(
        supabase.from("modules").select("id,name,pump_id,hub_id,module_code").order("name")
      );
      if (modulesRes.error) {
        modulesRes = await applyTenantFilter(
          supabase.from("modules").select("id,name,pump_id,hub_id").order("name")
        ) as typeof modulesRes;
      }
      if (cancelled) return;
      const assetRows = ((pumpsRes.data ?? []) as Record<string, unknown>[]).map((p) => ({
        id: String(p.id),
        name: String(p.name ?? p.id),
        fleetId: (p.fleet_id as string | null) ?? null,
        pumpCode: (p.pump_code as string | null) ?? null,
        ratedPowerKw: p.rated_power_kw != null ? Number(p.rated_power_kw) : null,
        ratedRpm: p.rated_rpm != null ? Number(p.rated_rpm) : null,
        model: (p.model as string | null) ?? null,
      }));
      const sensorRows = ((modulesRes.data ?? []) as Record<string, unknown>[]).map((m) => ({
        id: String(m.id),
        name: String(m.name ?? m.module_code ?? m.id),
        pumpId: (m.pump_id as string | null) ?? null,
        hubId: (m.hub_id as string | null) ?? null,
        moduleCode: (m.module_code as string | null) ?? null,
      }));
      setFleets(fleetList);
      setAssets(assetRows);
      setSensors(sensorRows);

      const stored = readStore();
      const urlFleet = searchParams.get("fleet") ?? "";
      const urlAsset = searchParams.get("id") ?? searchParams.get("pump_id") ?? "";
      const urlSensor = searchParams.get("sensor") ?? "";
      const urlWindow = searchParams.get("window") ?? "";

      const nextFleet =
        (urlFleet && fleetList.some((f) => f.id === urlFleet) && urlFleet) ||
        (stored.fleetId && fleetList.some((f) => f.id === stored.fleetId) && stored.fleetId) ||
        (fleetList.length === 1 ? fleetList[0].id : fleetList[0]?.id ?? "");
      const inFleet = assetRows.filter((a) => !nextFleet || a.fleetId === nextFleet || fleetList.length <= 1);
      const nextAsset =
        (urlAsset && inFleet.some((a) => a.id === urlAsset) && urlAsset) ||
        (stored.assetId && inFleet.some((a) => a.id === stored.assetId) && stored.assetId) ||
        (inFleet.length === 1 ? inFleet[0].id : inFleet[0]?.id ?? "");
      const onAsset = sensorRows.filter((s) => !nextAsset || s.pumpId === nextAsset);
      const nextSensor =
        (urlSensor && onAsset.some((s) => s.id === urlSensor) && urlSensor) ||
        (stored.sensorId && onAsset.some((s) => s.id === stored.sensorId) && stored.sensorId) ||
        (onAsset.length === 1 ? onAsset[0].id : onAsset[0]?.id ?? "");

      setFleetIdState(nextFleet);
      setAssetIdState(nextAsset);
      setSensorIdState(nextSensor);
      setWindowIdState(urlWindow || stored.windowId || "");
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  useEffect(() => {
    if (!assetId) {
      setWindows([]);
      return;
    }
    let cancelled = false;
    void listSignalWindows({
      pumpId: assetId,
      moduleId: sensorId || undefined,
    }).then(({ data }) => {
      if (cancelled) return;
      setWindows(data);
      setWindowIdState((cur) => {
        if (cur && data.some((w) => w.id === cur)) return cur;
        return data[0]?.id ?? "";
      });
    });
    return () => {
      cancelled = true;
    };
  }, [assetId, sensorId]);

  const assetsInFleet = useMemo(() => {
    if (!fleetId || fleets.length <= 1) return assets;
    return assets.filter((a) => a.fleetId === fleetId);
  }, [assets, fleetId, fleets.length]);

  const hasMultipleGroups = useMemo(() => {
    const ids = new Set(assets.map((a) => a.fleetId).filter((id): id is string => Boolean(id)));
    return fleets.length > 1 || ids.size > 1;
  }, [assets, fleets.length]);

  const sensorsOnAsset = useMemo(() => {
    if (!assetId) return sensors;
    const linked = sensors.filter((s) => s.pumpId === assetId);
    return linked.length ? linked : sensors;
  }, [sensors, assetId]);

  const persist = useCallback(
    (next: Selection) => {
      writeStore(next);
      const params = new URLSearchParams(searchParams);
      if (next.fleetId) params.set("fleet", next.fleetId);
      else params.delete("fleet");
      if (next.assetId) {
        params.set("id", next.assetId);
        params.set("pump_id", next.assetId);
      }
      if (next.sensorId) params.set("sensor", next.sensorId);
      else params.delete("sensor");
      if (next.windowId) params.set("window", next.windowId);
      else params.delete("window");
      const qs = params.toString();
      const target = `${location.pathname}${qs ? `?${qs}` : ""}`;
      if (`${location.pathname}${location.search}` !== target) {
        navigate(target, { replace: true });
      } else {
        setSearchParams(params, { replace: true });
      }
    },
    [location.pathname, location.search, navigate, searchParams, setSearchParams]
  );

  const setFleetId = useCallback(
    (id: string) => {
      const inFleet = assets.filter((a) => !id || a.fleetId === id);
      const nextAsset = inFleet.some((a) => a.id === assetId) ? assetId : inFleet[0]?.id ?? "";
      const onAsset = sensors.filter((s) => !nextAsset || s.pumpId === nextAsset);
      const nextSensor = onAsset.some((s) => s.id === sensorId) ? sensorId : onAsset[0]?.id ?? "";
      setFleetIdState(id);
      setAssetIdState(nextAsset);
      setSensorIdState(nextSensor);
      setWindowIdState("");
      persist({ fleetId: id, assetId: nextAsset, sensorId: nextSensor, windowId: "" });
    },
    [assets, assetId, sensors, sensorId, persist]
  );

  const setAssetId = useCallback(
    (id: string) => {
      const asset = assets.find((a) => a.id === id);
      const nextFleet = asset?.fleetId && fleets.some((f) => f.id === asset.fleetId) ? asset.fleetId : fleetId;
      const onAsset = sensors.filter((s) => s.pumpId === id);
      const nextSensor = onAsset.some((s) => s.id === sensorId) ? sensorId : onAsset[0]?.id ?? "";
      setFleetIdState(nextFleet);
      setAssetIdState(id);
      setSensorIdState(nextSensor);
      setWindowIdState("");
      persist({ fleetId: nextFleet, assetId: id, sensorId: nextSensor, windowId: "" });
    },
    [assets, fleets, fleetId, sensors, sensorId, persist]
  );

  const setSensorId = useCallback(
    (id: string) => {
      setSensorIdState(id);
      setWindowIdState("");
      persist({ fleetId, assetId, sensorId: id, windowId: "" });
    },
    [fleetId, assetId, persist]
  );

  const setWindowId = useCallback(
    (id: string) => {
      setWindowIdState(id);
      persist({ fleetId, assetId, sensorId, windowId: id });
    },
    [fleetId, assetId, sensorId, persist]
  );

  useEffect(() => {
    writeStore({ fleetId, assetId, sensorId, windowId });
  }, [fleetId, assetId, sensorId, windowId]);

  const value = useMemo<Ctx>(
    () => ({
      fleets,
      assets,
      sensors,
      windows,
      selection: { fleetId, assetId, sensorId, windowId },
      setFleetId,
      setAssetId,
      setSensorId,
      setWindowId,
      loading,
      assetsInFleet,
      sensorsOnAsset,
      hasMultipleGroups,
    }),
    [
      fleets,
      assets,
      sensors,
      windows,
      fleetId,
      assetId,
      sensorId,
      windowId,
      setFleetId,
      setAssetId,
      setSensorId,
      setWindowId,
      loading,
      assetsInFleet,
      sensorsOnAsset,
      hasMultipleGroups,
    ]
  );

  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useAssetSelection(): Ctx {
  const v = useContext(C);
  if (!v) {
    throw new Error("useAssetSelection must be used within AssetSelectionProvider");
  }
  return v;
}

export function useAssetSelectionOptional(): Ctx | null {
  return useContext(C);
}
