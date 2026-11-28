/**
 * Provisional product branding. Not a claim of registered trademarks
 * or a legally incorporated company.
 */
export const BRAND = {
  company: "AUTONEST",
  product: "SENTINEL",
  productDescription: "Industrial Asset Intelligence Platform",
  tagline: "Sense. Understand. Anticipate.",
  release: "SENTINEL Pilot V1.1",
  byline: "by AUTONEST",
  components: {
    sense: "SENTINEL Sense",
    gateway: "SENTINEL Gateway",
    cloud: "SENTINEL Cloud",
    monitor: "SENTINEL Monitor",
    intelligence: "SENTINEL Intelligence",
    control: "SENTINEL Control",
  },
} as const;

export const DISPLAY_TIMEZONE = "Asia/Dubai";

/** Measurement freshness — not physical gateway proof. */
export const FRESHNESS_RECENT_MS = 10 * 60 * 1000;
export const FRESHNESS_DELAYED_MS = 15 * 60 * 1000;

export const DOCUMENT_TITLE = `${BRAND.product} — ${BRAND.productDescription}`;
export const DOCUMENT_DESCRIPTION = `${BRAND.product}: ${BRAND.tagline} ${BRAND.productDescription} (${BRAND.release}).`;

export const PAGE_COPY = {
  overview: {
    title: "Overview",
    subtitle: "Asset condition and operational monitoring",
  },
  assetDetails: {
    title: "Asset Details",
    subtitle: "Equipment information, condition trends and monitoring history",
  },
  deepAnalysis: {
    title: "Deep Analysis",
    subtitle: "Vibration diagnostics and frequency analysis",
  },
  alerts: {
    title: "Alerts",
    subtitle: "Monitor asset condition alerts and operational exceptions",
  },
} as const;

/** Pilot commissioning criteria — not universal industrial standards. */
export const BASELINE_VALID_MEASUREMENTS = 288;
export const BASELINE_OBSERVATION_DAYS = 7;
export const BATTERY_ATTENTION_PCT = 20;
