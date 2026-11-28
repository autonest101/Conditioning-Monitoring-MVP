import { describe, expect, it } from "vitest";
import { normalizeAssetMediaPath } from "./assetMedia";

describe("normalizeAssetMediaPath", () => {
  it("strips bucket prefix and rejects traversal", () => {
    expect(normalizeAssetMediaPath("asset-media/tenants/a/photo.jpg")).toBe(
      "tenants/a/photo.jpg"
    );
    expect(normalizeAssetMediaPath("/tenants/a/photo.jpg")).toBe("tenants/a/photo.jpg");
    expect(normalizeAssetMediaPath("tenants/../secret.jpg")).toBeNull();
    expect(normalizeAssetMediaPath("")).toBeNull();
    expect(normalizeAssetMediaPath(null)).toBeNull();
  });
});
