import { Loader2 } from "lucide-react";

export function PageLoadingFallback() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-muted-foreground">
      <Loader2 className="h-8 w-8 animate-spin" aria-hidden />
      <p className="text-sm">Loading page…</p>
    </div>
  );
}
