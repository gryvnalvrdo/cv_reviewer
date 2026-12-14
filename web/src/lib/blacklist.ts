export const BLACKLIST_TAG = "__blacklist";
export const REVIEWED_TAG = "__reviewed";
export const BLACKLIST_NOTE_PREFIX = "[BLACKLIST]";

export function isCandidateBlacklisted(
  tags: string[] | null | undefined
): boolean {
  return Array.isArray(tags) && tags.includes(BLACKLIST_TAG);
}

export function isCandidateReviewed(
  tags: string[] | null | undefined
): boolean {
  return Array.isArray(tags) && tags.includes(REVIEWED_TAG);
}

export function getVisibleTalentTags(
  tags: string[] | null | undefined
): string[] {
  if (!Array.isArray(tags)) return [];
  return tags.filter((tag) => !tag.startsWith("__"));
}

export function addReviewedTag(tags: string[] | null | undefined): string[] {
  const list = Array.isArray(tags) ? [...tags] : [];
  if (!list.includes(REVIEWED_TAG)) {
    list.push(REVIEWED_TAG);
  }
  return list;
}

export function removeReviewedTag(tags: string[] | null | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  return tags.filter((tag) => tag !== REVIEWED_TAG);
}

export function addBlacklistTag(
  tags: string[] | null | undefined
): string[] {
  const list = Array.isArray(tags) ? [...tags] : [];
  if (!list.includes(BLACKLIST_TAG)) {
    list.push(BLACKLIST_TAG);
  }
  return list;
}

export function removeBlacklistTag(
  tags: string[] | null | undefined
): string[] {
  if (!Array.isArray(tags)) return [];
  return tags.filter((tag) => tag !== BLACKLIST_TAG);
}

export function formatBlacklistNote(reason: string): string {
  const cleaned = reason.trim();
  return cleaned
    ? `${BLACKLIST_NOTE_PREFIX} ${cleaned}`
    : `${BLACKLIST_NOTE_PREFIX} Ditandai tidak untuk dipanggil ulang oleh tim HR.`;
}

export function parseBlacklistNote(note: string): string | null {
  const trimmed = (note || "").trim();
  if (!trimmed.startsWith(BLACKLIST_NOTE_PREFIX)) return null;
  const body = trimmed.slice(BLACKLIST_NOTE_PREFIX.length).trim();
  return body || "Ditandai tidak untuk dipanggil ulang.";
}
