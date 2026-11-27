import {
  JobsBoardClient,
  type JobCardStats,
  type TodayInterviewPreview,
  type TopCandidatePreview,
} from "@/components/jobs/JobsBoardClient";
import { mergeCriteria } from "@/lib/constants";
import {
  isInterviewCancelledNote,
  parseInterviewScheduleNote,
} from "@/lib/interview-schedule";
import { evaluateCandidate } from "@/lib/scoring";
import { isAdminOrAbove } from "@/lib/roles";
import { getSessionProfile } from "@/lib/supabase/auth";
import {
  getCachedJobs,
  getCachedJobStatsCandidates,
} from "@/lib/supabase/data-cache";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";
import type {
  CandidateStage,
  PlatformSource,
} from "@/lib/types";
import { TIMEZONE_CONFIG } from "@/lib/wa-templates";

export default async function JobsPage() {
  const supabase = await createClient();

  const [allJobs, allCandidates, session, waSettings, notesRes] = await Promise.all([
    getCachedJobs(),
    getCachedJobStatsCandidates(supabase),
    getSessionProfile(),
    getWorkspaceWaSettings(supabase),
    supabase
      .from("candidate_notes")
      .select("candidate_id, note, created_at")
      .ilike("note", "%[Jadwal Interview]%")
      .order("created_at", { ascending: false })
      .limit(500),
  ]);

  const allowedJobIds = await getAllowedJobIdsForUser(session.profile);
  const jobs = allowedJobIds
    ? allJobs.filter((j) => allowedJobIds.has(j.id))
    : allJobs;
  const candidates = allowedJobIds
    ? allCandidates.filter((c) => allowedJobIds.has(c.job_id))
    : allCandidates;

  const jobMap = new Map(jobs.map((j) => [j.id, j]));
  const candMap = new Map(candidates.map((c) => [c.id, c]));
  const statsByJob: Record<string, JobCardStats> = {};
  const scoredTopPool: TopCandidatePreview[] = [];

  const tzIana =
    TIMEZONE_CONFIG[waSettings.timezone]?.iana || TIMEZONE_CONFIG.WITA.iana;
  const nowDate = new Date();
  const todayYmd = new Intl.DateTimeFormat("en-CA", {
    timeZone: tzIana,
  }).format(nowDate);
  const tomorrowYmd = new Intl.DateTimeFormat("en-CA", {
    timeZone: tzIana,
  }).format(new Date(nowDate.getTime() + 86_400_000));

  const todayInterviews: TodayInterviewPreview[] = [];
  const seenScheduleCands = new Set<string>();
  for (const row of notesRes.data || []) {
    const candId = String(row.candidate_id || "");
    if (!candId || seenScheduleCands.has(candId)) continue;
    const rawNote = String(row.note || "");
    if (isInterviewCancelledNote(rawNote)) {
      seenScheduleCands.add(candId);
      continue;
    }
    const cand = candMap.get(candId);
    if (!cand || cand.stage === "rejected") continue;
    const job = jobMap.get(cand.job_id);
    if (!job) continue;
    const parsed = parseInterviewScheduleNote(rawNote, waSettings.timezone);
    if (!parsed) continue;
    seenScheduleCands.add(candId);
    if (parsed.date !== todayYmd && parsed.date !== tomorrowYmd) continue;
    todayInterviews.push({
      candidateId: cand.id,
      candidateName: cand.nama,
      phone: cand.phone || "",
      jobTitle: job.title,
      jobSlug: job.slug,
      date: parsed.date,
      time: parsed.time,
      location: parsed.location,
      dayType: parsed.date === todayYmd ? "today" : "tomorrow",
    });
  }
  todayInterviews.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    return dateCmp !== 0 ? dateCmp : a.time.localeCompare(b.time);
  });

  for (const j of jobs) {
    statsByJob[j.id] = {
      total: 0,
      newCount: 0,
      shortlisted: 0,
      interviewCount: 0,
      highMatch: 0,
      todayCount: 0,
      lastAppliedAt: null,
      byPlatform: {},
    };
  }

  for (const c of candidates) {
    const plat = c.source_platform as PlatformSource;
    const st = statsByJob[c.job_id];
    if (!st) continue;
    st.total += 1;
    if (c.stage === "new") st.newCount += 1;
    if (c.shortlisted || c.stage === "shortlisted") st.shortlisted += 1;
    if (c.stage === "interview") st.interviewCount += 1;
    st.byPlatform[plat] = (st.byPlatform[plat] || 0) + 1;

    if (c.applied_at) {
      const appliedMs = Date.parse(c.applied_at);
      if (Number.isFinite(appliedMs)) {
        const appliedYmd = new Intl.DateTimeFormat("en-CA", {
          timeZone: tzIana,
        }).format(new Date(appliedMs));
        if (appliedYmd === todayYmd) {
          st.todayCount = (st.todayCount || 0) + 1;
        }
        if (
          !st.lastAppliedAt ||
          appliedMs > Date.parse(st.lastAppliedAt)
        ) {
          st.lastAppliedAt = c.applied_at;
        }
      }
    }

    const job = jobMap.get(c.job_id);
    if (job) {
      const crit = mergeCriteria(job.criteria);
      const ev = evaluateCandidate(c, crit);
      if (ev.maxPoints > 0 && ev.score >= 70) st.highMatch += 1;
      if (job.status === "active" && c.stage !== "rejected") {
        scoredTopPool.push({
          id: c.id,
          nama: c.nama,
          jobTitle: job.title,
          jobSlug: job.slug,
          score: ev.score,
          unscored: ev.maxPoints === 0,
          stage: c.stage as CandidateStage,
          source_platform: plat,
          pendidikan: c.tabel_pendidikan || c.pendidikan || "",
          pengalaman_raw:
            c.pengalaman_raw ||
            (c.pengalaman_tahun ? `${c.pengalaman_tahun} thn` : ""),
          lokasi: c.lokasi || "",
          shortlisted: Boolean(c.shortlisted),
        });
      }
    }
  }

  scoredTopPool.sort((a, b) => {
    const scoredDiff = Number(!b.unscored) - Number(!a.unscored);
    if (scoredDiff !== 0) return scoredDiff;
    if (b.score !== a.score) return b.score - a.score;
    return (b.shortlisted ? 1 : 0) - (a.shortlisted ? 1 : 0);
  });

  return (
    <JobsBoardClient
      initialJobs={jobs}
      statsByJob={statsByJob}
      topCandidates={scoredTopPool.slice(0, 5)}
      todayInterviews={todayInterviews}
      waSettings={waSettings}
      isAdmin={isAdminOrAbove(session.profile?.role)}
    />
  );
}
