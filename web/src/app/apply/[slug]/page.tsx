import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicApplyForm } from "@/components/apply/PublicApplyForm";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ScreeningQuestion } from "@/lib/types";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const admin = createAdminClient();
  if (!admin) {
    return {
      title: "Form Lamaran",
      robots: { index: false, follow: false },
    };
  }
  const { data: job } = await admin
    .from("jobs")
    .select("title, status")
    .eq("slug", slug)
    .maybeSingle();

  return {
    title:
      job?.title && job.status !== "draft"
        ? `Lamar: ${job.title}`
        : "Form Lamaran",
    description: "Formulir lamaran kerja resmi.",
    robots: { index: false, follow: false },
  };
}

export default async function PublicApplyPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ src?: string; mode?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;

  const admin = createAdminClient();
  if (!admin) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-amber-200 bg-white p-6 text-center space-y-2">
          <h1 className="text-base font-bold text-zinc-900">
            Formulir Lamaran Belum Tersedia
          </h1>
          <p className="text-xs text-zinc-600">
            Layanan penerimaan lamaran sedang belum aktif. Silakan hubungi tim
            rekrutmen terkait untuk informasi lebih lanjut.
          </p>
        </div>
      </div>
    );
  }

  const { data: job } = await admin
    .from("jobs")
    .select("slug, title, department, location, description, status, screening_questions")
    .eq("slug", slug)
    .maybeSingle();

  if (!job || job.status === "draft") {
    notFound();
  }

  if (job.status === "closed") {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-zinc-200 bg-white p-6 text-center space-y-2">
          <h1 className="text-base font-bold text-zinc-900">
            Lowongan {job.title} Sudah Ditutup
          </h1>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Terima kasih atas ketertarikan Anda. Posisi ini sudah terisi atau
            masa penerimaan lamaran telah berakhir.
          </p>
        </div>
      </div>
    );
  }

  return (
    <PublicApplyForm
      slug={job.slug}
      jobTitle={job.title}
      department={job.department || ""}
      location={job.location || ""}
      description={job.description || ""}
      questions={(job.screening_questions || []) as ScreeningQuestion[]}
      sourceParam={sp.src || "apply_link"}
      quickCvOnly={sp.mode === "cv"}
    />
  );
}
