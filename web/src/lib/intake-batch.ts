export type DateFilterPreset =
  | "all"
  | "latest"
  | "today"
  | "3d"
  | "7d"
  | "since";

export interface CandidateArrivalLike {
  applied_at?: string | null;
  created_at?: string | null;
  tanggal_melamar?: string | null;
}

export interface LatestBatchInfo {
  hasDistinctBatch: boolean;
  cutoffMs: number | null;
  latestMs: number | null;
  totalCount: number;
}

export const DEFAULT_BATCH_GAP_MS = 2 * 60 * 60 * 1000;

export function getCandidateArrivalMs(
  candidate: CandidateArrivalLike
): number {
  const candidates = [
    candidate.applied_at,
    candidate.created_at,
    candidate.tanggal_melamar,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
  }
  return Number.NaN;
}

export function detectLatestIntakeBatch(
  candidates: CandidateArrivalLike[],
  gapMs = DEFAULT_BATCH_GAP_MS
): LatestBatchInfo {
  const times: number[] = [];
  for (const cand of candidates) {
    const ms = getCandidateArrivalMs(cand);
    if (Number.isFinite(ms)) {
      times.push(ms);
    }
  }
  if (times.length === 0) {
    return {
      hasDistinctBatch: false,
      cutoffMs: null,
      latestMs: null,
      totalCount: 0,
    };
  }

  times.sort((a, b) => b - a);

  let idx = 0;
  while (idx + 1 < times.length && times[idx] - times[idx + 1] <= gapMs) {
    idx += 1;
  }

  const batchCount = idx + 1;
  const cutoffMs = times[idx];
  const latestMs = times[0];

  return {
    hasDistinctBatch: batchCount > 0 && batchCount < times.length,
    cutoffMs,
    latestMs,
    totalCount: batchCount,
  };
}

export function parseSinceCutoffMs(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateMatch) {
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);
    const dt = new Date(year, month - 1, day, 0, 0, 0, 0);
    if (
      dt.getFullYear() === year &&
      dt.getMonth() === month - 1 &&
      dt.getDate() === day
    ) {
      return dt.getTime();
    }
    return null;
  }

  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

export function matchesIntakeDateFilter(
  arrivalMs: number,
  filter: DateFilterPreset,
  options?: {
    nowMs?: number;
    latestBatchCutoffMs?: number | null;
    customSinceDate?: string;
  }
): boolean {
  if (filter === "all") return true;
  if (!Number.isFinite(arrivalMs)) return false;

  if (filter === "latest") {
    return (
      options?.latestBatchCutoffMs != null &&
      arrivalMs >= options.latestBatchCutoffMs
    );
  }

  if (filter === "since") {
    const cutoff = parseSinceCutoffMs(options?.customSinceDate || "");
    return cutoff !== null && arrivalMs >= cutoff;
  }

  const start = new Date(options?.nowMs ?? Date.now());
  start.setHours(0, 0, 0, 0);
  const todayStart = start.getTime();

  if (filter === "today") {
    return arrivalMs >= todayStart;
  }
  if (filter === "3d") {
    return arrivalMs >= todayStart - 2 * 86_400_000;
  }
  return arrivalMs >= todayStart - 6 * 86_400_000;
}

export function formatSinceDateLabel(raw: string): string {
  const trimmed = raw.trim();
  const ms = parseSinceCutoffMs(trimmed);
  if (ms === null) return trimmed;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(ms));
  }

  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

export function formatBatchTimestamp(ms: number): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}
