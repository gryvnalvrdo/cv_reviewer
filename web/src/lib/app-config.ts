function parsePositiveIntEnv(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const parsed = Number.parseInt(String(raw || ""), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

const extensionVersion = (
  process.env.NEXT_PUBLIC_EXTENSION_VERSION || "2.5.0"
).trim();

const cvParseMaxMb = parsePositiveIntEnv(
  process.env.NEXT_PUBLIC_MAX_CV_PARSE_MB,
  4,
  1,
  25
);
const cvAttachMaxMb = parsePositiveIntEnv(
  process.env.NEXT_PUBLIC_MAX_CV_ATTACH_MB,
  10,
  1,
  50
);
const posterMaxMb = parsePositiveIntEnv(
  process.env.NEXT_PUBLIC_MAX_POSTER_MB,
  15,
  1,
  50
);
const posterDetectMaxMb = parsePositiveIntEnv(
  process.env.NEXT_PUBLIC_MAX_POSTER_DETECT_MB,
  5,
  1,
  20
);

export const APP_BRAND = {
  name: (process.env.NEXT_PUBLIC_APP_NAME || "CV Reviewer").trim(),
  subtitle: (process.env.NEXT_PUBLIC_APP_SUBTITLE || "Rekrutmen Internal").trim(),
  logoUrl: (process.env.NEXT_PUBLIC_BRAND_LOGO_URL || "/brand-logo.svg").trim(),
  logoPngUrl: (
    process.env.NEXT_PUBLIC_BRAND_LOGO_PNG_URL || "/brand-logo.png"
  ).trim(),
  ogImageUrl: (
    process.env.NEXT_PUBLIC_OG_IMAGE_URL || "/opengraph-image.png"
  ).trim(),
  defaultCityPlaceholder: (
    process.env.NEXT_PUBLIC_DEFAULT_CITY_PLACEHOLDER || "Jakarta / Makassar"
  ).trim(),
  calendarDomain: (
    process.env.NEXT_PUBLIC_CALENDAR_DOMAIN || "cvreviewer.local"
  ).trim(),
};

export const EXTENSION_CONFIG = {
  version: extensionVersion,
  downloadHref: `/downloads/cv-reviewer-extension.zip?v=${encodeURIComponent(
    extensionVersion
  )}`,
  storeUrl: (
    process.env.NEXT_PUBLIC_CHROME_EXTENSION_STORE_URL || ""
  ).trim(),
};

export const UPLOAD_LIMITS = {
  cvParseMaxMb,
  cvParseMaxBytes: cvParseMaxMb * 1024 * 1024,
  cvAttachMaxMb,
  cvAttachMaxBytes: cvAttachMaxMb * 1024 * 1024,
  posterMaxMb,
  posterMaxBytes: posterMaxMb * 1024 * 1024,
  posterDetectMaxMb,
  posterDetectMaxBytes: posterDetectMaxMb * 1024 * 1024,
};

export function formatFileSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export function resolveMetadataBaseUrl(): URL | undefined {
  const candidates = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ];
  for (const raw of candidates) {
    const trimmed = (raw || "").trim();
    if (!trimmed) continue;
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    try {
      return new URL(withProtocol);
    } catch {
      continue;
    }
  }
  if (process.env.NODE_ENV !== "production") {
    return new URL("http://localhost:3000");
  }
  return undefined;
}
