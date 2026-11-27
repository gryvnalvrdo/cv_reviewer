import { NextResponse } from "next/server";
import { recordActivity } from "@/lib/activity";
import { isAdminOrAbove, isSuperAdmin } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

interface ListedStorageFile {
  path: string;
  jobId: string;
  bytes: number;
}

async function listAllResumeFiles(
  admin: NonNullable<ReturnType<typeof createAdminClient>>
): Promise<{ files: ListedStorageFile[]; bucketOk: boolean }> {
  const files: ListedStorageFile[] = [];
  const { data: rootFolders, error: rootErr } = await admin.storage
    .from("resumes")
    .list("jobs", { limit: 1000 });

  if (rootErr) {
    return { files: [], bucketOk: false };
  }

  const folderNames = (rootFolders || [])
    .map((entry) => entry.name)
    .filter((name) => Boolean(name));

  for (const jobFolder of folderNames) {
    let offset = 0;
    while (true) {
      const { data: entries, error: listErr } = await admin.storage
        .from("resumes")
        .list(`jobs/${jobFolder}`, { limit: 1000, offset });

      if (listErr || !entries || entries.length === 0) {
        break;
      }

      for (const item of entries) {
        if (!item.name || item.id === null) continue;
        const sizeRaw =
          (item.metadata as Record<string, unknown> | null)?.size ?? 0;
        const bytes = Number.isFinite(Number(sizeRaw)) ? Number(sizeRaw) : 0;
        files.push({
          path: `jobs/${jobFolder}/${item.name}`,
          jobId: jobFolder,
          bytes,
        });
      }

      if (entries.length < 1000) break;
      offset += 1000;
    }
  }

  return { files, bucketOk: true };
}

export async function GET() {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin atau HR Admin yang dapat mengakses status sistem." },
      { status: 403 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi." },
      { status: 503 }
    );
  }

  const [
    { data: jobs, error: jobsErr },
    { data: candidatePaths },
    { count: activeUsersCount },
    { count: superAdminCount },
    storageResult,
    rateLimitProbe,
  ] = await Promise.all([
    admin.from("jobs").select("id, title, slug, status"),
    admin
      .from("candidates")
      .select("cv_file_path")
      .not("cv_file_path", "is", null),
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true),
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "super_admin")
      .eq("is_active", true),
    listAllResumeFiles(admin),
    Promise.resolve(
      admin.rpc("check_rate_limit", {
        p_key: "system:health-probe",
        p_limit: 5000,
        p_window_seconds: 60,
      })
    )
      .then((res) => !res.error)
      .catch(() => false),
  ]);

  const referencedPaths = new Set(
    (candidatePaths || [])
      .map((row) => String(row.cv_file_path || ""))
      .filter(Boolean)
  );

  const jobMap = new Map(
    (jobs || []).map((j) => [
      String(j.id),
      {
        title: String(j.title || "Lowongan"),
        slug: String(j.slug || ""),
        status: String(j.status || "active"),
      },
    ])
  );

  let totalBytes = 0;
  let orphanCount = 0;
  let orphanBytes = 0;
  const bytesByJob = new Map<string, { fileCount: number; totalBytes: number }>();

  for (const file of storageResult.files) {
    totalBytes += file.bytes;
    if (!referencedPaths.has(file.path)) {
      orphanCount += 1;
      orphanBytes += file.bytes;
    }
    const cur = bytesByJob.get(file.jobId) || { fileCount: 0, totalBytes: 0 };
    cur.fileCount += 1;
    cur.totalBytes += file.bytes;
    bytesByJob.set(file.jobId, cur);
  }

  const topJobs = Array.from(bytesByJob.entries())
    .map(([jobId, stats]) => {
      const meta = jobMap.get(jobId);
      return {
        jobId,
        title: meta?.title || "Lowongan Terhapus / Arsip",
        slug: meta?.slug || "",
        status: meta?.status || "closed",
        fileCount: stats.fileCount,
        totalBytes: stats.totalBytes,
      };
    })
    .sort((a, b) => b.totalBytes - a.totalBytes)
    .slice(0, 5);

  const quotaMb = Math.max(
    100,
    Number(process.env.SUPABASE_STORAGE_QUOTA_MB || 1024) || 1024
  );
  const totalMb = Number((totalBytes / (1024 * 1024)).toFixed(2));
  const orphanMb = Number((orphanBytes / (1024 * 1024)).toFixed(2));

  return NextResponse.json({
    ok: true,
    storage: {
      totalBytes,
      totalMb,
      fileCount: storageResult.files.length,
      quotaMb,
      usagePercent: Math.min(100, Number(((totalMb / quotaMb) * 100).toFixed(1))),
      orphanCount,
      orphanBytes,
      orphanMb,
      topJobs,
    },
    diagnostics: {
      databaseOk: !jobsErr,
      storageOk: storageResult.bucketOk,
      aiGatewayConfigured: Boolean(
        process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN
      ),
      documentScannerActive: true,
      rateLimitBackend: rateLimitProbe ? "postgres" : "memory",
      hasActiveSuperAdmin: (superAdminCount || 0) > 0,
      superAdminCount: superAdminCount || 0,
      activeUsersCount: activeUsersCount || 0,
      digestTelegramConfigured: Boolean(
        process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID
      ),
      digestEmailConfigured: Boolean(
        process.env.RESEND_API_KEY && process.env.DIGEST_FROM_EMAIL
      ),
    },
  });
}

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isSuperAdmin(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Super Admin (IT) yang dapat membersihkan file yatim." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  if (body?.action !== "cleanup_orphans") {
    return NextResponse.json(
      { ok: false, error: "Aksi tidak dikenali." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi." },
      { status: 503 }
    );
  }

  const [{ data: candidatePaths }, storageResult] = await Promise.all([
    admin
      .from("candidates")
      .select("cv_file_path")
      .not("cv_file_path", "is", null),
    listAllResumeFiles(admin),
  ]);

  const referenced = new Set(
    (candidatePaths || [])
      .map((row) => String(row.cv_file_path || ""))
      .filter(Boolean)
  );

  const orphanPaths = storageResult.files
    .filter((file) => !referenced.has(file.path))
    .map((file) => file.path);

  if (orphanPaths.length === 0) {
    return NextResponse.json({ ok: true, deletedFiles: 0 });
  }

  let deletedFiles = 0;
  for (let i = 0; i < orphanPaths.length; i += 100) {
    const batch = orphanPaths.slice(i, i + 100);
    const { error: rmErr } = await admin.storage.from("resumes").remove(batch);
    if (!rmErr) {
      deletedFiles += batch.length;
    }
  }

  const supabase = await createClient();
  await recordActivity(supabase, profile, {
    action: "storage.cleanup_orphans",
    entity_type: "storage",
    summary: `Membersihkan ${deletedFiles} file yatim dari bucket penyimpanan CV`,
    metadata: { deletedFiles },
  });

  return NextResponse.json({ ok: true, deletedFiles });
}
