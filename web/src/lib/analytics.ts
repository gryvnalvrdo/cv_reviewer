import { mergeCriteria, PLATFORM_META } from "./constants";
import { evaluateCandidate } from "./scoring";
import type { CandidateRecord, JobRecord, PlatformSource } from "./types";
import {
  DEFAULT_SCORE_THRESHOLDS,
  type ScoreThresholds,
} from "./wa-templates";

export interface FunnelStepMetric {
  key: string;
  label: string;
  count: number;
  percentOfTotal: number;
}

export interface PlatformAnalyticsRow {
  platform: PlatformSource;
  label: string;
  total: number;
  matched70: number;
  matchedRate: number;
  shortlisted: number;
  interview: number;
  offer: number;
  avgScore: number;
}

export interface JobAnalyticsRow {
  jobId: string;
  slug: string;
  title: string;
  status: JobRecord["status"];
  total: number;
  matched70: number;
  matchedRate: number;
  shortlisted: number;
  interview: number;
  offer: number;
  avgResponseHours: number | null;
}

export interface RecruitmentAnalyticsReport {
  summary: {
    total: number;
    matched70: number;
    matchedRate: number;
    shortlisted: number;
    interview: number;
    offer: number;
    rejected: number;
    interviewRate: number;
    offerRate: number;
    avgResponseHours: number | null;
  };
  funnel: FunnelStepMetric[];
  byPlatform: PlatformAnalyticsRow[];
  byJob: JobAnalyticsRow[];
}

function calcResponseHours(c: CandidateRecord): number | null {
  if (!c.applied_at || !c.whatsapp_invited_at) return null;
  const start = new Date(c.applied_at).getTime();
  const end = new Date(c.whatsapp_invited_at).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  const hours = (end - start) / 3_600_000;
  if (hours > 24 * 90) return null;
  return hours;
}

function toRate(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function computeRecruitmentAnalytics(
  jobs: JobRecord[],
  candidates: CandidateRecord[],
  filter: {
    jobId?: string;
    status?: "all" | "active" | "closed";
    scoreThresholds?: ScoreThresholds;
  } = {}
): RecruitmentAnalyticsReport {
  const strongThreshold =
    filter.scoreThresholds?.strong ?? DEFAULT_SCORE_THRESHOLDS.strong;
  const jobMap = new Map(jobs.map((j) => [j.id, j]));
  const criteriaByJob = new Map(
    jobs.map((j) => [j.id, mergeCriteria(j.criteria)])
  );

  const visibleJobs = jobs.filter((j) => {
    if (filter.jobId && filter.jobId !== "all" && j.id !== filter.jobId) {
      return false;
    }
    if (
      filter.status &&
      filter.status !== "all" &&
      j.status !== filter.status
    ) {
      return false;
    }
    return true;
  });
  const visibleJobIds = new Set(visibleJobs.map((j) => j.id));

  let total = 0;
  let matched70 = 0;
  let shortlisted = 0;
  let interview = 0;
  let offer = 0;
  let rejected = 0;
  let responseSum = 0;
  let responseCount = 0;

  const platformBuckets = new Map<
    PlatformSource,
    {
      total: number;
      matched70: number;
      shortlisted: number;
      interview: number;
      offer: number;
      scoreSum: number;
      scoredCount: number;
    }
  >();

  const jobBuckets = new Map<
    string,
    {
      total: number;
      matched70: number;
      shortlisted: number;
      interview: number;
      offer: number;
      respSum: number;
      respCount: number;
    }
  >();

  for (const job of visibleJobs) {
    jobBuckets.set(job.id, {
      total: 0,
      matched70: 0,
      shortlisted: 0,
      interview: 0,
      offer: 0,
      respSum: 0,
      respCount: 0,
    });
  }

  for (const c of candidates) {
    if (!visibleJobIds.has(c.job_id)) continue;
    const job = jobMap.get(c.job_id);
    if (!job) continue;

    const crit = criteriaByJob.get(c.job_id)!;
    const ev = evaluateCandidate(c, crit);
    const passed75 = ev.maxPoints > 0 && ev.score >= strongThreshold;
    const isShortlisted = Boolean(c.shortlisted) || c.stage === "shortlisted";
    const isInterview = c.stage === "interview";
    const isOffer = c.stage === "offer";
    const isRejected = c.stage === "rejected";
    const respHrs = calcResponseHours(c);

    total++;
    if (passed75) matched70++;
    if (isShortlisted) shortlisted++;
    if (isInterview) interview++;
    if (isOffer) offer++;
    if (isRejected) rejected++;
    if (respHrs !== null) {
      responseSum += respHrs;
      responseCount++;
    }

    const plat = c.source_platform;
    const pb = platformBuckets.get(plat) || {
      total: 0,
      matched70: 0,
      shortlisted: 0,
      interview: 0,
      offer: 0,
      scoreSum: 0,
      scoredCount: 0,
    };
    pb.total++;
    if (passed75) pb.matched70++;
    if (isShortlisted) pb.shortlisted++;
    if (isInterview) pb.interview++;
    if (isOffer) pb.offer++;
    if (ev.maxPoints > 0) {
      pb.scoreSum += ev.score;
      pb.scoredCount++;
    }
    platformBuckets.set(plat, pb);

    const jb = jobBuckets.get(c.job_id)!;
    jb.total++;
    if (passed75) jb.matched70++;
    if (isShortlisted) jb.shortlisted++;
    if (isInterview) jb.interview++;
    if (isOffer) jb.offer++;
    if (respHrs !== null) {
      jb.respSum += respHrs;
      jb.respCount++;
    }
  }

  const funnel: FunnelStepMetric[] = [
    {
      key: "total",
      label: "Total Pelamar Masuk",
      count: total,
      percentOfTotal: total > 0 ? 100 : 0,
    },
    {
      key: "matched",
      label: `Lolos Kriteria (≥ ${strongThreshold}%)`,
      count: matched70,
      percentOfTotal: toRate(matched70, total),
    },
    {
      key: "shortlisted",
      label: "Masuk Shortlist",
      count: shortlisted,
      percentOfTotal: toRate(shortlisted, total),
    },
    {
      key: "interview",
      label: "Tahap Interview",
      count: interview,
      percentOfTotal: toRate(interview, total),
    },
    {
      key: "offer",
      label: "Tahap Offer",
      count: offer,
      percentOfTotal: toRate(offer, total),
    },
    {
      key: "rejected",
      label: "Ditolak",
      count: rejected,
      percentOfTotal: toRate(rejected, total),
    },
  ];

  const byPlatform: PlatformAnalyticsRow[] = Array.from(
    platformBuckets.entries()
  )
    .map(([platform, b]) => ({
      platform,
      label: PLATFORM_META[platform]?.label || platform,
      total: b.total,
      matched70: b.matched70,
      matchedRate: toRate(b.matched70, b.total),
      shortlisted: b.shortlisted,
      interview: b.interview,
      offer: b.offer,
      avgScore: b.scoredCount > 0 ? Math.round(b.scoreSum / b.scoredCount) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const byJob: JobAnalyticsRow[] = visibleJobs
    .map((job) => {
      const b = jobBuckets.get(job.id)!;
      return {
        jobId: job.id,
        slug: job.slug,
        title: job.title,
        status: job.status,
        total: b.total,
        matched70: b.matched70,
        matchedRate: toRate(b.matched70, b.total),
        shortlisted: b.shortlisted,
        interview: b.interview,
        offer: b.offer,
        avgResponseHours:
          b.respCount > 0
            ? Math.round((b.respSum / b.respCount) * 10) / 10
            : null,
      };
    })
    .sort((a, b) => b.total - a.total);

  return {
    summary: {
      total,
      matched70,
      matchedRate: toRate(matched70, total),
      shortlisted,
      interview,
      offer,
      rejected,
      interviewRate: toRate(interview + offer, total),
      offerRate: toRate(offer, total),
      avgResponseHours:
        responseCount > 0
          ? Math.round((responseSum / responseCount) * 10) / 10
          : null,
    },
    funnel,
    byPlatform,
    byJob,
  };
}
