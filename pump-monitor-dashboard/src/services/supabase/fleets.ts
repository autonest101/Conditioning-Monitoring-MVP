import { supabase } from "../../lib/supabaseClient";
import { applyTenantFilter } from "../../lib/tenant";

export type FleetOption = { id: string; name: string };

/**
 * Loads named fleets when `fleets` exists; otherwise derives distinct `fleet_id` values from `pumps`.
 */
export async function fetchFleetsForTenant(): Promise<FleetOption[]> {
  if (!supabase) return [];

  const fq = applyTenantFilter(
    supabase.from("fleets").select("id,name").order("name", { ascending: true })
  );
  const { data: fleetRows, error: fleetErr } = await fq;

  if (!fleetErr && fleetRows && fleetRows.length > 0) {
    return fleetRows as FleetOption[];
  }

  const pq = applyTenantFilter(supabase.from("pumps").select("fleet_id"));
  const { data: pumpRows, error: pumpErr } = await pq;

  if (pumpErr || !pumpRows?.length) return [];

  const ids = [
    ...new Set(
      (pumpRows as { fleet_id: string | null }[])
        .map((p) => p.fleet_id)
        .filter((id): id is string => id != null && id !== "")
    ),
  ];

  return ids.map((id) => ({
    id,
    name: `Fleet ${id.slice(0, 8)}…`,
  }));
}
