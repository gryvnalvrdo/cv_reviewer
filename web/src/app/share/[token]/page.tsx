import { CheckCircle2, FileText, MapPin, ShieldAlert } from "lucide-react";
import { PlatformBadge, ScorePill, StagePill } from "@/components/ui/Badge";
import { mergeCriteria } from "@/lib/constants";
import { extractCleanEducation, extractCleanRole } from "@/lib/format";
import { evaluateCandidate } from "@/lib/scoring";
import { verifyShortlistShareToken } from "@/lib/share-token";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  CandidateRecord,
  CandidateStage,
  JobRecord,
  PlatformSource,
} from "@/lib/types";

export const dynamic = "force-dynamic";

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
  const [{ data: jobRow }, { data: candRows }] = await Promise.all([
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
  const candidates = ((candRows || []) as CandidateRecord[])
    .map((c) => {
      const ev = evaluateCandidate(c, criteria);
      return { cand: c, ...ev };
    })
    .sort((a, b) => b.score - a.score);

  return (
    <main className="min-h-screen bg-zinc-50 py-8 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-5">
        <header className="rounded-xl border border-zinc-200 bg-white p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
            <span className="font-semibold uppercase tracking-wide text-zinc-700">
              Ringkasan Shortlist untuk Review Manager (Read-Only)
            </span>
            <span>
              Dibagikan oleh {payload.by} · Berlaku s/d{" "}
              {new Date(payload.exp).toLocaleDateString("id-ID")}
            </span>
          </div>
          <h1 className="text-xl font-bold text-zinc-900">{job.title}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            {job.location ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                <span>{job.location}</span>
              </span>
            ) : null}
            <span>·</span>
            <span className="font-mono-num text-zinc-800 font-medium">
              {candidates.length} kandidat terpilih
            </span>
          </div>
        </header>

        <div className="space-y-3">
          {candidates.map(({ cand, score, reasons }, idx) => (
            <article
              key={cand.id}
              className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-xs text-zinc-400">
                      #{idx + 1}
                    </span>
                    <h2 className="text-base font-bold text-zinc-900">
                      {cand.nama}
                    </h2>
                    <StagePill stage={cand.stage as CandidateStage} />
                    <PlatformBadge
                      platform={cand.source_platform as PlatformSource}
                    />
                  </div>
                  <div className="text-xs text-zinc-700">
                    {extractCleanRole(cand)} · {extractCleanEducation(cand)}
                  </div>
                  <div className="text-[11px] text-zinc-500 flex flex-wrap gap-2">
                    {cand.lokasi ? <span>{cand.lokasi}</span> : null}
                    {cand.pengalaman_raw ? (
                      <span>· {cand.pengalaman_raw}</span>
                    ) : null}
                    {cand.gaji_raw ? <span>· Gaji: {cand.gaji_raw}</span> : null}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <ScorePill score={score} />
                  {cand.cv_file_path ? (
                    <a
                      href={`/api/public/share/${encodeURIComponent(
                        token
                      )}/cv/${cand.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Lihat CV PDF</span>
                    </a>
                  ) : null}
                </div>
              </div>

              {cand.ai_summary ? (
                <div className="rounded-lg bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 text-xs text-zinc-700 leading-relaxed">
                  {cand.ai_summary}
                </div>
              ) : null}

              {reasons.filter((r) => r.passed).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {reasons
                    .filter((r) => r.passed)
                    .slice(0, 6)
                    .map((r, rIdx) => (
                      <span
                        key={rIdx}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] text-emerald-800"
                      >
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        <span>{r.text.replace(/^\[[^\]]+\]\s*/, "")}</span>
                      </span>
                    ))}
                </div>
              )}
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
