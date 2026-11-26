import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicApplyForm } from "@/components/apply/PublicApplyForm";
import { findJobByPublicApplyCode } from "@/lib/public-apply-code";
import { createAdminClient } from "@/lib/supabase/admin";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const admin = createAdminClient();
  if (!admin) {
    return {
      title: "Drop CV · Karier MegaPonsel",
      description: "Portal kirim CV resmi MegaPonsel.",
      robots: { index: false, follow: false },
    };
  }
  const { data: rows } = await admin
    .from("jobs")
    .select("id, title, location, status")
    .neq("status", "draft");

  const job = findJobByPublicApplyCode(rows || [], slug);
  const title = job?.title
    ? `${job.title} · Karier MegaPonsel`
    : "Drop CV · Karier MegaPonsel";
  const description = job?.title
    ? `Kirim CV (PDF atau DOCX) untuk posisi ${job.title}${
        job.location ? ` (${job.location})` : ""
      } di MegaPonsel. Tanpa isi formulir panjang.`
    : "Portal kirim CV resmi MegaPonsel.";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      locale: "id_ID",
      siteName: "Karier MegaPonsel",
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

  const { data: rows } = await admin
    .from("jobs")
    .select("id, slug, title, department, location, description, status")
    .neq("status", "draft");

  const job = findJobByPublicApplyCode(rows || [], slug);

  if (!job) {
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
      applyCode={slug}
      jobTitle={job.title}
      department={job.department || ""}
      location={job.location || ""}
      description={job.description || ""}
      sourceParam={sp.src || "apply_link"}
    />
  );
}
