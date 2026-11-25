import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { getAuthenticatedProfile, hashApiToken } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const CreateTokenSchema = z.object({
  label: z.string().trim().min(2, "Label token minimal 2 karakter").max(80),
});

export async function GET() {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }

  const supabase = await createClient();
  const { data: tokens, error: dbErr } = await supabase
    .from("api_tokens")
    .select("id, label, last_used_at, revoked_at, created_at")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false });

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, tokens: tokens || [] });
}

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!["admin", "recruiter"].includes(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Admin atau Recruiter yang dapat membuat token ekstensi." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateTokenSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "Label token tidak valid." },
      { status: 400 }
    );
  }

  const rawToken = `cvr_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashApiToken(rawToken);

  const supabase = await createClient();
  const { data: row, error: dbErr } = await supabase
    .from("api_tokens")
    .insert({
      user_id: profile.id,
      label: parsed.data.label,
      token_hash: tokenHash,
    })
    .select("id, label, last_used_at, revoked_at, created_at")
    .single();

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  await recordActivity(supabase, profile, {
    action: "create_api_token",
    entity_type: "api_token",
    entity_id: row.id,
    summary: `Membuat token Chrome Extension: ${parsed.data.label}`,
  });

  return NextResponse.json(
    {
      ok: true,
      token: row,
      plaintextToken: rawToken,
    },
    { status: 201 }
  );
}

export async function DELETE(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id") || "";
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json(
      { ok: false, error: "ID token tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { error: dbErr } = await supabase
    .from("api_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id);

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  await recordActivity(supabase, profile, {
    action: "revoke_api_token",
    entity_type: "api_token",
    entity_id: id,
    summary: `Mencabut token Chrome Extension ID ${id}`,
  });

  return NextResponse.json({ ok: true });
}
