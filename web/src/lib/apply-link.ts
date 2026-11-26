export function buildPublicApplyPath(
  publicApplyCode: string,
  source?: string
): string {
  const cleanCode = publicApplyCode.trim().toLowerCase();
  if (!cleanCode) return "/apply";
  const src = (source || "").trim().toLowerCase();
  if (!src || src === "apply_link") {
    return `/apply/${cleanCode}`;
  }
  return `/apply/${cleanCode}?src=${encodeURIComponent(src)}`;
}
