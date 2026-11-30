import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";
import { isHrRole, normalizeUserRole } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashApiToken } from "@/lib/supabase/auth";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
import type { Profile } from "@/lib/types";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const ExtLoginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  password: z.string().min(6, "Kata sandi wajib diisi.").max(120),
  device_label: z.string().trim().min(2).max(80).optional().default("Chrome HR"),
});

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request) {
  const ip = getClientIp(request);

  const rl = await checkRateLimitPersistent(`ext-login:${ip}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Terlalu banyak percobaan login. Coba lagi nanti." },
      { status: 429, headers: CORS_HEADERS }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = ExtLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Email atau kata sandi tidak valid.",
      },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    return NextResponse.json(
      { ok: false, error: "Konfigurasi autentikasi server belum lengkap." },
      { status: 503, headers: CORS_HEADERS }
    );
  }

  const authClient = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { email, password, device_label } = parsed.data;
  const { data: authData, error: authErr } =
    await authClient.auth.signInWithPassword({
      email: email.toLowerCase(),
      password,
    });

  if (authErr || !authData.user) {
    return NextResponse.json(
      { ok: false, error: "Email atau kata sandi salah." },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi." },
      { status: 503, headers: CORS_HEADERS }
    );
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("id, email, full_name, role, is_active, created_at")
    .eq("id", authData.user.id)
    .maybeSingle();

  if (
    !profile ||
    !profile.is_active ||
    !isHrRole(profile.role)
  ) {
    return NextResponse.json(
      { ok: false, error: "Akun HR tidak aktif atau tidak memiliki akses." },
      { status: 403, headers: CORS_HEADERS }
    );
  }

  const normalizedProfile: Profile = {
    id: String(profile.id),
    email: String(profile.email || ""),
    full_name: String(profile.full_name || ""),
    role: normalizeUserRole(profile.role),
    is_active: Boolean(profile.is_active),
    created_at: String(profile.created_at || new Date().toISOString()),
  };

  const rawToken = `cvr_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashApiToken(rawToken);

  const { error: insertErr } = await admin.from("api_tokens").insert({
    user_id: normalizedProfile.id,
    label: device_label,
    token_hash: tokenHash,
  });

  if (insertErr) {
    return NextResponse.json(
      { ok: false, error: insertErr.message },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  const [{ data: jobs }, allowedJobIds] = await Promise.all([
    admin
      .from("jobs")
      .select("id, slug, title, department, location, status")
      .eq("status", "active")
      .order("created_at", { ascending: false }),
    getAllowedJobIdsForUser(normalizedProfile, admin),
  ]);

  const visibleJobs = allowedJobIds
    ? (jobs || []).filter((j) => allowedJobIds.has(String(j.id)))
    : jobs || [];

  try {
    await admin.from("activity_logs").insert({
      actor_id: normalizedProfile.id,
      actor_name: normalizedProfile.full_name || normalizedProfile.email,
      actor_role: normalizedProfile.role,
      action: "create_api_token",
      entity_type: "api_token",
      entity_id: normalizedProfile.id,
      summary: `Menghubungkan Chrome Extension (${device_label})`,
      metadata: {},
    });
  } catch {}

  return NextResponse.json(
    {
      ok: true,
      token: rawToken,
      user: {
        full_name: normalizedProfile.full_name,
        email: normalizedProfile.email,
        role: normalizedProfile.role,
      },
      jobs: visibleJobs,
    },
    { headers: CORS_HEADERS }
  );
}
