import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const ForgotPasswordSchema = z.object({
  email: z.string().trim().email("Masukkan alamat email yang valid."),
});

function resolveAppOrigin(request: Request): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim();
  if (configured) {
    return configured.replace(/\/$/, "");
  }
  return new URL(request.url).origin;
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRl = await checkRateLimitPersistent(
    `forgot-pw-ip:${ip}`,
    6,
    15 * 60_000
  );
  if (!ipRl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Terlalu banyak permintaan atur ulang sandi. Tunggu beberapa menit lalu coba lagi.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipRl.retryAfterSec) },
      }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = ForgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Format email tidak valid.",
      },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const emailRl = await checkRateLimitPersistent(
    `forgot-pw-email:${email}`,
    3,
    15 * 60_000
  );
  if (!emailRl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Permintaan reset untuk email ini baru saja dikirim. Periksa kotak masuk atau tunggu sebentar.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(emailRl.retryAfterSec) },
      }
    );
  }

  const genericMessage =
    "Jika email tersebut terdaftar dan aktif di portal HR, tautan atur ulang kata sandi telah dikirim.";

  const admin = createAdminClient();
  if (admin) {
    const { data: profile } = await admin
      .from("profiles")
      .select("id, is_active")
      .ilike("email", email)
      .maybeSingle();

    if (!profile || !profile.is_active) {
      return NextResponse.json({ ok: true, message: genericMessage });
    }
  }

  const supabase = await createClient();
  const origin = resolveAppOrigin(request);
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });

  return NextResponse.json({ ok: true, message: genericMessage });
}
