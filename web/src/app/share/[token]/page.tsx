import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import {
  ShareReviewClient,
  type ManagerFeedbackItem,
  type ShareCandidateCardData,
} from "@/components/share/ShareReviewClient";
import { mergeCriteria } from "@/lib/constants";
import { extractCleanEducation, extractCleanRole } from "@/lib/format";
import { evaluateCandidate } from "@/lib/scoring";
import {
  parseManagerFeedbackNote,
  verifyShortlistShareToken,
} from "@/lib/share-token";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  CandidateRecord,
  CandidateStage,
  JobRecord,
  PlatformSource,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ringkasan Kandidat Shortlist",
  robots: { index: false, follow: false },
};

export default async function PublicShortlistSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const verified = verifyShortlistShareToken(token);

  if (!verified.ok) {
    return (
      <main className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-zinc-200 bg-white p-6 text-center space-y-3">
          <div className="mx-auto h-11 w-11 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="text-base font-bold text-zinc-900">
            Tautan Tidak Dapat Dibuka
          </h1>
          <p className="text-xs text-zinc-600 leading-relaxed">
            {verified.error} Silakan minta tautan review shortlist terbaru kepada
            tim HR.
          </p>
        </div>
      </main>
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return (
      <main className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-zinc-200 bg-white p-6 text-center text-xs text-zinc-600">
          Layanan review sementara tidak tersedia.
        </div>
      </main>
    );
  }

  const { payload } = verified;
  const [{ data: jobRow }, { data: candRows }, { data: noteRows }] =
    await Promise.all([
      admin
        .from("jobs")
        .select("id, title, department, location, criteria")
        .eq("id", payload.j)
        .maybeSingle(),
      admin
        .from("candidates")
        .select("*")
        .eq("job_id", payload.j)
        .in("id", payload.ids),
      admin
        .from("candidate_notes")
        .select("id, candidate_id, note, created_at")
        .in("candidate_id", payload.ids)
        .ilike("note", "[Review Manager]%")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

  if (!jobRow) {
    return (
      <main className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-zinc-200 bg-white p-6 text-center text-xs text-zinc-600">
          Data lowongan sudah tidak tersedia.
        </div>
      </main>
    );
  }

  const job = jobRow as Pick<
    JobRecord,
    "id" | "title" | "department" | "location" | "criteria"
  >;
  const criteria = mergeCriteria(job.criteria);
  const candidates: ShareCandidateCardData[] = (
    (candRows || []) as CandidateRecord[]
  )
    .map((c) => {
      const ev = evaluateCandidate(c, criteria);
      return {
        id: c.id,
        nama: c.nama,
        stage: c.stage as CandidateStage,
        source_platform: c.source_platform as PlatformSource,
        lokasi: c.lokasi || "",
        pengalaman_raw: c.pengalaman_raw || "",
        gaji_raw: c.gaji_raw || "",
        roleLabel: extractCleanRole(c),
        educationLabel: extractCleanEducation(c),
        ai_summary: c.ai_summary || "",
        cv_file_path: c.cv_file_path || null,
        score: ev.score,
        unscored: ev.maxPoints === 0,
        reasons: ev.reasons,
      };
    })
    .sort((a, b) => b.score - a.score);

  const initialFeedbacks: ManagerFeedbackItem[] = [];
  for (const row of noteRows || []) {
    const parsed = parseManagerFeedbackNote(String(row.note || ""));
    if (!parsed) continue;
    initialFeedbacks.push({
      id: String(row.id),
      candidate_id: String(row.candidate_id),
      reviewerName: parsed.reviewerName,
      decision: parsed.decision,
      decisionLabel: parsed.decisionLabel,
      comment: parsed.comment,
      created_at: String(row.created_at),
    });
  }

  return (
    <ShareReviewClient
      token={token}
      jobTitle={job.title}
      jobLocation={job.location || ""}
      sharedBy={payload.by}
      expiresAtIso={new Date(payload.exp).toISOString()}
      candidates={candidates}
      initialFeedbacks={initialFeedbacks}
    />
  );
}
