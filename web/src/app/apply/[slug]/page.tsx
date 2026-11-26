import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Briefcase, Clock, MapPin } from "lucide-react";
import { PublicApplyForm } from "@/components/apply/PublicApplyForm";
import { buildPublicApplyPath } from "@/lib/apply-link";
import {
  evaluateJobIntakeStatus,
  extractJobIntakeSettings,
  normalizeScreeningQuestions,
} from "@/lib/job-intake";
import {
  derivePublicApplyCode,
  findJobByPublicApplyCode,
} from "@/lib/public-apply-code";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";
import type { JobStatus } from "@/lib/types";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const admin = createAdminClient();
  if (!admin) {
    return {
      title: "Drop CV",
      description: "Portal pengiriman CV.",
      robots: { index: false, follow: false },
    };
  }
  const { data: rows } = await admin
    .from("jobs")
    .select("id, title, location, status")
    .neq("status", "draft");

  const job = findJobByPublicApplyCode(rows || [], slug);
  const title = job?.title ? `${job.title} · Drop CV` : "Drop CV";
  const description = job?.title
    ? `Kirim CV (PDF, DOCX, atau foto) untuk posisi ${job.title}${
        job.location ? ` (${job.location})` : ""
      }.`
    : "Portal pengiriman CV.";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      locale: "id_ID",
      images: [
        {
          url: "/opengraph-image.png",
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    robots: { index: false, follow: false },
  };
}

export default async function PublicApplyPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ src?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;

  const admin = createAdminClient();
  if (!admin) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-amber-200 bg-white p-6 text-center space-y-2">
          <h1 className="text-base font-bold text-zinc-900">
            Portal Unggah CV Belum Tersedia
          </h1>
          <p className="text-xs text-zinc-600">
            Layanan penerimaan lamaran sedang belum aktif. Silakan hubungi tim
            rekrutmen terkait untuk informasi lebih lanjut.
          </p>
        </div>
      </div>
    );
  }

  const [{ data: rows }, waSettings] = await Promise.all([
    admin
      .from("jobs")
      .select(
        "id, slug, title, department, location, description, status, criteria, screening_questions"
      )
      .neq("status", "draft"),
    getWorkspaceWaSettings(admin),
  ]);

  const jobRows = rows || [];
  const job = findJobByPublicApplyCode(jobRows, slug);

  if (!job) {
    notFound();
  }

  const intakeSettings = extractJobIntakeSettings(job.criteria);
  const { count: applicantCount } = await admin
    .from("candidates")
    .select("id", { count: "exact", head: true })
    .eq("job_id", job.id);

  const intakeStatus = evaluateJobIntakeStatus({
    jobStatus: job.status as JobStatus,
    intakeSettings,
    applicantCount: applicantCount ?? 0,
    timezone: waSettings.timezone,
  });

  if (!intakeStatus.accepting) {
    if (intakeStatus.reason === "draft") {
      notFound();
    }

    const defaultClosedReason =
      intakeStatus.reason === "paused"
        ? "Penerimaan CV baru melalui tautan ini sedang dihentikan sementara oleh tim HR."
        : intakeStatus.reason === "deadline_passed" && intakeStatus.deadlineLongLabel
          ? `Batas pengiriman CV hingga ${intakeStatus.deadlineLongLabel} telah berakhir.`
          : intakeStatus.reason === "quota_reached"
            ? "Kuota penerimaan CV untuk posisi ini telah terpenuhi."
            : "Masa penerimaan lamaran untuk posisi ini telah berakhir dan tidak menerima CV baru.";

    let openOtherJobs: Array<{
      id: string;
      title: string;
      location: string;
      applyPath: string;
    }> = [];

    if (intakeSettings.show_other_jobs) {
      const candidatesOther = jobRows.filter(
        (other) => other.id !== job.id && other.status === "active"
      );
      if (candidatesOther.length > 0) {
        const { data: otherCounts } = await admin
          .from("candidates")
          .select("job_id")
          .in(
            "job_id",
            candidatesOther.map((o) => o.id)
          );
        const countByJobId = new Map<string, number>();
        for (const row of otherCounts || []) {
          const jid = String(row.job_id || "");
          countByJobId.set(jid, (countByJobId.get(jid) || 0) + 1);
        }

        openOtherJobs = candidatesOther
          .filter((other) => {
            const otherSettings = extractJobIntakeSettings(other.criteria);
            const ev = evaluateJobIntakeStatus({
              jobStatus: other.status as JobStatus,
              intakeSettings: otherSettings,
              applicantCount: countByJobId.get(other.id) ?? 0,
              timezone: waSettings.timezone,
            });
            return ev.accepting;
          })
          .slice(0, 5)
          .map((other) => ({
            id: String(other.id),
            title: String(other.title || ""),
            location: String(other.location || ""),
            applyPath: buildPublicApplyPath(
              derivePublicApplyCode(String(other.id))
            ),
          }));
      }
    }

    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full space-y-4">
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4 shadow-xs text-center">
            <div className="mx-auto h-11 w-11 rounded-full bg-zinc-100 border border-zinc-200 text-zinc-700 flex items-center justify-center">
              <Clock className="h-5 w-5" strokeWidth={1.75} />
            </div>

            <div className="space-y-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  intakeStatus.reason === "paused"
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                {intakeStatus.reason === "paused"
                  ? "Sementara Dijeda"
                  : "Penerimaan Ditutup"}
              </span>

              <h1 className="text-lg font-bold text-zinc-900">
                Lowongan {job.title} Sudah Ditutup
              </h1>

              {job.location ? (
                <div className="inline-flex items-center gap-1 text-xs text-zinc-500">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{job.location}</span>
                </div>
              ) : null}
            </div>

            <p className="text-xs text-zinc-600 leading-relaxed whitespace-pre-line">
              {intakeSettings.closed_message || defaultClosedReason}
            </p>
          </div>

          {openOtherJobs.length > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
                <Briefcase className="h-3.5 w-3.5 text-zinc-700" />
                <span>Lowongan Lain yang Masih Dibuka</span>
              </div>
              <div className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 overflow-hidden">
                {openOtherJobs.map((other) => (
                  <Link
                    key={other.id}
                    href={other.applyPath}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-zinc-50 transition text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-900 truncate">
                        {other.title}
                      </div>
                      {other.location ? (
                        <div className="text-[11px] text-zinc-500 truncate">
                          {other.location}
                        </div>
                      ) : null}
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <PublicApplyForm
      applyCode={slug}
      jobTitle={job.title}
      department={job.department || ""}
      location={job.location || ""}
      description={job.description || ""}
      sourceParam={sp.src || "apply_link"}
      closesAtLabel={intakeStatus.deadlineLongLabel || undefined}
      applyFields={intakeSettings.apply_fields}
      screeningQuestions={normalizeScreeningQuestions(job.screening_questions)}
    />
  );
}
