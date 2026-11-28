import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { readAccelUnit, writeAccelUnit, type AccelUnit } from "../lib/units";

type Ctx = {
  unit: AccelUnit;
  setUnit: (u: AccelUnit) => void;
};

const C = createContext<Ctx | null>(null);

export function AccelUnitProvider({ children }: { children: ReactNode }) {
  const [unit, setUnitState] = useState<AccelUnit>(() =>
    typeof window === "undefined" ? "mg" : readAccelUnit()
  );
  const setUnit = useCallback((u: AccelUnit) => {
    setUnitState(u);
    writeAccelUnit(u);
  }, []);
  const value = useMemo(() => ({ unit, setUnit }), [unit, setUnit]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useAccelUnit(): Ctx {
  const v = useContext(C);
  if (!v) return { unit: "mg", setUnit: () => undefined };
  return v;
}
