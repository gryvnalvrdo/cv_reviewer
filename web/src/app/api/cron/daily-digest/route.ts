import { NextResponse } from "next/server";
import { mergeCriteria } from "@/lib/constants";
import { isSuperAdmin } from "@/lib/roles";
import { evaluateCandidate } from "@/lib/scoring";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import type { CandidateRecord, ScreeningCriteria } from "@/lib/types";

interface DigestResult {
  ok: boolean;
  count24h: number;
  byJob: Array<{
    jobId: string;
    title: string;
    slug: string;
    count: number;
  }>;
  topCandidates: Array<{
    nama: string;
    jobTitle: string;
    score: number;
  }>;
  previewText: string;
  delivered: {
    telegram: boolean;
    email: boolean;
  };
}

async function isAuthorizedRequest(request: Request): Promise<boolean> {
  const cronSecret = (process.env.CRON_SECRET || "").trim();
  const authHeader = request.headers.get("authorization") || "";
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return true;
  }

  const { profile } = await getAuthenticatedProfile();
  return Boolean(profile && isSuperAdmin(profile.role));
}

async function buildAndSendDigest(dryRun: boolean): Promise<DigestResult> {
  const admin = createAdminClient();
  if (!admin) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi.");
  }

  const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [{ data: jobs }, { data: recentCands }, { data: adminProfiles }] =
    await Promise.all([
      admin.from("jobs").select("id, title, slug, criteria, status"),
      admin
        .from("candidates")
        .select("*")
        .gte("applied_at", sinceIso)
        .order("applied_at", { ascending: false })
        .limit(300),
      admin
        .from("profiles")
        .select("email, role, is_active")
        .in("role", ["super_admin", "admin"])
        .eq("is_active", true),
    ]);

  const jobMap = new Map(
    (jobs || []).map((j) => [
      String(j.id),
      {
        id: String(j.id),
        title: String(j.title || "Lowongan"),
        slug: String(j.slug || ""),
        criteria: mergeCriteria(
          (j.criteria as Partial<ScreeningCriteria> | null) || undefined
        ),
      },
    ])
  );

  const cands = (recentCands || []) as CandidateRecord[];
  const byJobMap = new Map<
    string,
    { jobId: string; title: string; slug: string; count: number }
  >();
  const scored: Array<{ nama: string; jobTitle: string; score: number }> = [];

  for (const cand of cands) {
    const job = jobMap.get(String(cand.job_id));
    if (!job) continue;

    const current = byJobMap.get(job.id) || {
      jobId: job.id,
      title: job.title,
      slug: job.slug,
      count: 0,
    };
    current.count += 1;
    byJobMap.set(job.id, current);

    const evaluated = evaluateCandidate(cand, job.criteria);
    scored.push({
      nama: cand.nama || "Pelamar",
      jobTitle: job.title,
      score: evaluated.score,
    });
  }

  const byJob = Array.from(byJobMap.values()).sort((a, b) => b.count - a.count);
  const topCandidates = scored.sort((a, b) => b.score - a.score).slice(0, 5);

  const lines: string[] = [
    `Ringkasan Pelamar Masuk (24 Jam Terakhir): ${cands.length} pelamar`,
  ];
  if (byJob.length > 0) {
    lines.push("", "Per Lowongan:");
    for (const row of byJob) {
      lines.push(`· ${row.title}: ${row.count} pelamar`);
    }
  }
  if (topCandidates.length > 0) {
    lines.push("", "Kandidat Skor Tertinggi:");
    for (const item of topCandidates) {
      lines.push(`· ${item.nama} (${item.jobTitle}): ${item.score}%`);
    }
  }
  const previewText = lines.join("\n");

  const delivered = { telegram: false, email: false };
  if (dryRun) {
    return {
      ok: true,
      count24h: cands.length,
      byJob,
      topCandidates,
      previewText,
      delivered,
    };
  }

  const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (botToken && chatId) {
    const tgRes = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: previewText,
        }),
      }
    ).catch(() => null);
    delivered.telegram = Boolean(tgRes?.ok);
  }

  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  const fromEmail = (process.env.DIGEST_FROM_EMAIL || "").trim();
  if (resendKey && fromEmail) {
    const configuredRecipients = (process.env.DIGEST_RECIPIENT_EMAILS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const recipients =
      configuredRecipients.length > 0
        ? configuredRecipients
        : (adminProfiles || [])
            .map((p) => String(p.email || "").trim())
            .filter(Boolean);

    if (recipients.length > 0) {
      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resendKey}`,
        },
        body: JSON.stringify({
          from: fromEmail,
          to: recipients,
          subject: `Ringkasan CV Reviewer (${cands.length} Pelamar Baru 24 Jam)`,
          text: previewText,
        }),
      }).catch(() => null);
      delivered.email = Boolean(emailRes?.ok);
    }
  }

  return {
    ok: true,
    count24h: cands.length,
    byJob,
    topCandidates,
    previewText,
    delivered,
  };
}

export async function GET(request: Request) {
  const authorized = await isAuthorizedRequest(request);
  if (!authorized) {
    return NextResponse.json(
      { ok: false, error: "Akses ditolak." },
      { status: 403 }
    );
  }

  const url = new URL(request.url);
  const dryRun = url.searchParams.get("dryRun") === "1";

  try {
    const result = await buildAndSendDigest(dryRun);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Gagal menyusun digest.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const authorized = await isAuthorizedRequest(request);
  if (!authorized) {
    return NextResponse.json(
      { ok: false, error: "Akses ditolak." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const dryRun = Boolean(body?.dryRun);

  try {
    const result = await buildAndSendDigest(dryRun);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Gagal mengirim digest.",
      },
      { status: 500 }
    );
  }
}
