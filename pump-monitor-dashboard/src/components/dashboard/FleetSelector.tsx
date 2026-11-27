import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import type { FleetOption } from "../../services/supabase/fleets";

interface FleetSelectorProps {
  fleets: FleetOption[];
  selectedFleetId: string;
  onFleetChange: (fleetId: string) => void;
  disabled?: boolean;
}

export function FleetSelector({
  fleets,
  selectedFleetId,
  onFleetChange,
  disabled,
}: FleetSelectorProps) {
  return (
    <Select
      value={selectedFleetId}
      onValueChange={onFleetChange}
      disabled={disabled || fleets.length === 0}
    >
      <SelectTrigger className="w-[280px]">
        <SelectValue placeholder="Select an asset group" />
      </SelectTrigger>
      <SelectContent>
        {fleets.map((f) => (
          <SelectItem key={f.id} value={f.id}>
            {f.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
