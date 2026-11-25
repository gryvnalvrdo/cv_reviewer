import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashApiToken } from "@/lib/supabase/auth";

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
  const forwarded = request.headers.get("x-forwarded-for");
  const ip =
    (forwarded ? forwarded.split(",")[0].trim() : null) ||
    request.headers.get("x-real-ip") ||
    "local";

  const rl = checkRateLimit(`ext-login:${ip}`, 10, 15 * 60_000);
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
    .select("id, email, full_name, role, is_active")
    .eq("id", authData.user.id)
    .maybeSingle();

  if (
    !profile ||
    !profile.is_active ||
    !["admin", "recruiter"].includes(profile.role)
  ) {
    return NextResponse.json(
      { ok: false, error: "Akun HR tidak aktif atau tidak memiliki akses." },
      { status: 403, headers: CORS_HEADERS }
    );
  }

  const rawToken = `cvr_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashApiToken(rawToken);

  const { error: insertErr } = await admin.from("api_tokens").insert({
    user_id: profile.id,
    label: device_label,
    token_hash: tokenHash,
  });

  if (insertErr) {
    return NextResponse.json(
      { ok: false, error: insertErr.message },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  const { data: jobs } = await admin
    .from("jobs")
    .select("id, slug, title, department, location, status")
    .eq("status", "active")
    .order("created_at", { ascending: false });

  try {
    await admin.from("activity_logs").insert({
      actor_id: profile.id,
      actor_name: profile.full_name || profile.email,
      actor_role: profile.role,
      action: "create_api_token",
      entity_type: "api_token",
      entity_id: profile.id,
      summary: `Menghubungkan Chrome Extension (${device_label})`,
      metadata: {},
    });
  } catch {}

  return NextResponse.json(
    {
      ok: true,
      token: rawToken,
      user: {
        full_name: profile.full_name,
        email: profile.email,
        role: profile.role,
      },
      jobs: jobs || [],
    },
    { headers: CORS_HEADERS }
  );
}
