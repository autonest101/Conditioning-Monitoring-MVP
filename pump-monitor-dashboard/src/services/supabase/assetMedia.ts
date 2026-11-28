import { supabase } from "../../lib/supabaseClient";

export const ASSET_MEDIA_BUCKET = "asset-media";
export const ASSET_MEDIA_SIGNED_TTL_SEC = 300;

type CacheEntry = { url: string; expiresAtMs: number };

const cache = new Map<string, CacheEntry>();

export function clearAssetMediaCache(): void {
  cache.clear();
}

export function normalizeAssetMediaPath(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  let p = String(raw).trim();
  if (!p) return null;
  p = p.replace(/^asset-media\//i, "").replace(/^\/+/, "");
  if (!p || p.includes("..")) return null;
  return p;
}

function remainingMs(entry: CacheEntry): number {
  return entry.expiresAtMs - Date.now();
}

/**
 * Short-lived signed URL for a private object. Never uses getPublicUrl.
 * Caller must be an authenticated tenant user; RLS/storage policies stay server-side.
 */
export async function createAssetMediaSignedUrl(
  rawPath: string | null | undefined
): Promise<string | null> {
  const path = normalizeAssetMediaPath(rawPath);
  if (!path || !supabase) return null;

  const hit = cache.get(path);
  if (hit && remainingMs(hit) > 30_000) return hit.url;

  const { data, error } = await supabase.storage
    .from(ASSET_MEDIA_BUCKET)
    .createSignedUrl(path, ASSET_MEDIA_SIGNED_TTL_SEC);

  if (error || !data?.signedUrl) return null;

  cache.set(path, {
    url: data.signedUrl,
    expiresAtMs: Date.now() + ASSET_MEDIA_SIGNED_TTL_SEC * 1000,
  });
  return data.signedUrl;
}
