import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";
import { Button } from "../ui/button";
import { useAuth } from "../../context/AuthContext";
import { createAssetMediaSignedUrl } from "../../services/supabase/assetMedia";

type AssetPrivateImageProps = {
  path: string | null | undefined;
  alt: string;
  placeholder: string;
  className?: string;
  previewTitle: string;
};

export function AssetPrivateImage({
  path,
  alt,
  placeholder,
  className,
  previewTitle,
}: AssetPrivateImageProps) {
  const { tenantId, session } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!path || !session) {
      setUrl(null);
      return;
    }
    const load = () => {
      void createAssetMediaSignedUrl(path).then((signed) => {
        if (!cancelled) setUrl(signed);
      });
    };
    load();
    const id = window.setInterval(load, 240_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [path, tenantId, session?.user?.id]);

  if (!path || !url) {
    return (
      <div
        className={
          className ??
          "rounded-lg border bg-muted/30 flex items-center justify-center min-h-[140px] p-3 text-center text-xs text-muted-foreground"
        }
      >
        {placeholder}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        className="rounded-lg border overflow-hidden min-h-[140px] bg-muted/20 focus:outline-none focus:ring-2 focus:ring-ring"
        onClick={() => setOpen(true)}
        aria-label={`Enlarge ${alt}`}
      >
        <img src={url} alt={alt} className="h-full w-full max-h-[180px] object-cover" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl p-3">
          <DialogTitle className="text-sm">{previewTitle}</DialogTitle>
          <img src={url} alt={alt} className="w-full max-h-[80vh] object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}

type NameplateButtonProps = {
  path: string | null | undefined;
};

export function ViewNameplateButton({ path }: NameplateButtonProps) {
  const { tenantId, session } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!path || !session) {
      setUrl(null);
      setFailed(false);
      return;
    }
    void createAssetMediaSignedUrl(path).then((signed) => {
      if (cancelled) return;
      setUrl(signed);
      setFailed(!signed);
    });
    return () => {
      cancelled = true;
    };
  }, [path, tenantId, session?.user?.id, open]);

  if (!path) return null;

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-7 text-xs mt-2"
        onClick={() => setOpen(true)}
      >
        View specification plate
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl p-3">
          <DialogTitle className="text-sm">Specification plate</DialogTitle>
          {url ? (
            <img src={url} alt="Equipment specification plate" className="w-full max-h-[80vh] object-contain" />
          ) : (
            <p className="text-sm text-muted-foreground">
              {failed ? "Specification plate could not be retrieved." : "Loading…"}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
