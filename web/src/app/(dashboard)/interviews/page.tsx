import {
  InterviewsClient,
  type ScheduledInterviewItem,
  type UnscheduledInterviewCandidate,
} from "@/components/interviews/InterviewsClient";
import {
  isInterviewCancelledNote,
  parseInterviewConfirmationNote,
  parseInterviewScheduleNote,
  type InterviewConfirmationStatus,
} from "@/lib/interview-schedule";
import { getSessionProfile } from "@/lib/supabase/auth";
import { getCachedJobs } from "@/lib/supabase/data-cache";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";
import type { PlatformSource } from "@/lib/types";

export default async function InterviewsPage() {
  const supabase = await createClient();

  const [allJobs, notesRes, interviewCandsRes, waSettings, session] = await Promise.all([
    getCachedJobs(),
    supabase
      .from("candidate_notes")
      .select("id, candidate_id, note, created_at")
      .or("note.ilike.%[Jadwal Interview]%,note.ilike.%[Konfirmasi Interview]%")
      .order("created_at", { ascending: false })
      .limit(400),
    supabase
      .from("candidates")
      .select(
        "id, nama, phone, email, source_platform, job_id, stage, whatsapp_invited_at"
      )
      .eq("stage", "interview")
      .order("applied_at", { ascending: false }),
    getWorkspaceWaSettings(supabase),
    getSessionProfile(),
  ]);

  const allowedJobIds = await getAllowedJobIdsForUser(session.profile);
  const jobs = allowedJobIds
    ? allJobs.filter((j) => allowedJobIds.has(j.id))
    : allJobs;

  const jobById = new Map(jobs.map((j) => [j.id, j]));
  const noteCandidateIds = Array.from(
    new Set(
      (notesRes.data || []).map((n) => String(n.candidate_id)).filter(Boolean)
    )
  );

  const missingIds = noteCandidateIds.filter(
    (id) => !(interviewCandsRes.data || []).some((c) => c.id === id)
  );

  let extraCands: Array<{
    id: string;
    nama: string;
    phone: string;
    email: string;
    source_platform: string;
    job_id: string;
    stage: string;
    whatsapp_invited_at: string | null;
  }> = [];

  if (missingIds.length > 0) {
    const { data } = await supabase
      .from("candidates")
      .select(
        "id, nama, phone, email, source_platform, job_id, stage, whatsapp_invited_at"
      )
      .in("id", missingIds);
    extraCands = data || [];
  }

  const candById = new Map<
    string,
    {
      id: string;
      nama: string;
      phone: string;
      email: string;
      source_platform: string;
      job_id: string;
      stage: string;
      whatsapp_invited_at: string | null;
    }
  >();

  for (const c of [...(interviewCandsRes.data || []), ...extraCands]) {
    candById.set(c.id, c);
  }

  const latestByCand = new Map<string, ScheduledInterviewItem>();
  const confirmationByCand = new Map<string, InterviewConfirmationStatus>();
  const seenCands = new Set<string>();
  for (const noteRow of notesRes.data || []) {
    const candId = String(noteRow.candidate_id || "");
    if (!candId || seenCands.has(candId)) continue;
    const rawNote = String(noteRow.note || "");
    const parsedConfirm = parseInterviewConfirmationNote(rawNote);
    if (parsedConfirm) {
      if (!confirmationByCand.has(candId)) {
        confirmationByCand.set(candId, parsedConfirm);
      }
      continue;
    }
    if (isInterviewCancelledNote(rawNote)) {
      seenCands.add(candId);
      continue;
    }
    const parsed = parseInterviewScheduleNote(rawNote, waSettings.timezone);
    if (!parsed) continue;
    seenCands.add(candId);
    const cand = candById.get(candId);
    const job = cand ? jobById.get(cand.job_id) : undefined;
    if (!cand || !job || cand.stage === "rejected") continue;

    latestByCand.set(candId, {
      id: String(noteRow.id),
      candidateId: cand.id,
      candidateName: cand.nama,
      phone: cand.phone || "",
      email: cand.email || "",
      sourcePlatform: cand.source_platform as PlatformSource,
      jobId: job.id,
      jobTitle: job.title,
      jobSlug: job.slug,
      date: parsed.date,
      time: parsed.time,
      location: parsed.location,
      slotKey: parsed.slotKey,
      whatsappInvitedAt: cand.whatsapp_invited_at,
      confirmationStatus: confirmationByCand.get(candId) || "pending",
    });
  }

  const scheduled = Array.from(latestByCand.values());
  const unscheduled: UnscheduledInterviewCandidate[] = [];

  for (const c of interviewCandsRes.data || []) {
    if (latestByCand.has(c.id)) continue;
    const job = jobById.get(c.job_id);
    if (!job) continue;
    unscheduled.push({
      id: c.id,
      nama: c.nama,
      phone: c.phone || "",
      email: c.email || "",
      sourcePlatform: c.source_platform as PlatformSource,
      jobId: job.id,
      jobTitle: job.title,
      jobSlug: job.slug,
      whatsappInvitedAt: c.whatsapp_invited_at,
    });
  }

  return (
    <InterviewsClient
      scheduled={scheduled}
      unscheduled={unscheduled}
      waSettings={waSettings}
    />
  );
}
