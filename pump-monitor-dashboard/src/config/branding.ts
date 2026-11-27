/**
 * Provisional product branding. Not a claim of registered trademarks
 * or a legally incorporated company.
 */
export const BRAND = {
  company: "AUTONEST",
  product: "SENTINEL",
  productDescription: "Industrial Asset Intelligence Platform",
  tagline: "Sense. Understand. Anticipate.",
  release: "SENTINEL Pilot V1.0",
  byline: "by AUTONEST",
  components: {
    sense: "SENTINEL Sense",
    gateway: "SENTINEL Gateway",
    cloud: "SENTINEL Cloud",
    monitor: "SENTINEL Monitor",
    intelligence: "SENTINEL Intelligence",
  },
} as const;

export const DISPLAY_TIMEZONE = "Asia/Dubai";

/** Measurement freshness — not physical gateway proof. */
export const FRESHNESS_RECENT_MS = 10 * 60 * 1000;
export const FRESHNESS_DELAYED_MS = 15 * 60 * 1000;

export const DOCUMENT_TITLE = `${BRAND.product} — ${BRAND.productDescription}`;
export const DOCUMENT_DESCRIPTION = `${BRAND.product}: ${BRAND.tagline} ${BRAND.productDescription} (${BRAND.release}).`;
