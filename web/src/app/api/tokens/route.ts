import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import {
  canManageTargetUser,
  isAdminOrAbove,
  isHrRole,
  normalizeUserRole,
} from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile, hashApiToken } from "@/lib/supabase/auth";
import { getSuperAdminContext } from "@/lib/supabase/roles-server";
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
  let query = supabase
    .from("api_tokens")
    .select("id, user_id, label, last_used_at, revoked_at, created_at")
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (!isAdminOrAbove(profile.role)) {
    query = query.eq("user_id", profile.id);
  }
  const { data: tokens, error: dbErr } = await query;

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
  if (!isHrRole(profile.role)) {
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
    .select("id, user_id, label, last_used_at, revoked_at, created_at")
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
  const reader = createAdminClient() || supabase;
  const { data: targetToken } = await reader
    .from("api_tokens")
    .select("id, label, user_id")
    .eq("id", id)
    .maybeSingle();

  if (!targetToken) {
    return NextResponse.json(
      { ok: false, error: "Perangkat Chrome tidak ditemukan." },
      { status: 404 }
    );
  }

  if (targetToken.user_id !== profile.id) {
    if (!isAdminOrAbove(profile.role)) {
      return NextResponse.json(
        { ok: false, error: "Anda hanya dapat mencabut perangkat Chrome milik Anda sendiri." },
        { status: 403 }
      );
    }

    const [{ data: ownerRow }, { hasActiveSuperAdmin, primarySuperAdminId }] =
      await Promise.all([
        reader
          .from("profiles")
          .select("id, role")
          .eq("id", targetToken.user_id)
          .maybeSingle(),
        getSuperAdminContext(reader),
      ]);

    const ownerRole = normalizeUserRole(ownerRow?.role);
    const allowed = canManageTargetUser(
      profile.role,
      ownerRole,
      hasActiveSuperAdmin,
      {
        actorIsPrimarySuperAdmin: profile.id === primarySuperAdminId,
        targetIsPrimarySuperAdmin: targetToken.user_id === primarySuperAdminId,
      }
    );

    if (!allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "Anda tidak memiliki izin mencabut perangkat milik akun ini.",
        },
        { status: 403 }
      );
    }
  }

  const { error: dbErr } = await reader
    .from("api_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id);

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  let ownerSuffix = "";
  if (targetToken?.user_id && targetToken.user_id !== profile.id) {
    const { data: owner } = await supabase
      .from("profiles")
      .select("full_name, email")
      .eq("id", targetToken.user_id)
      .maybeSingle();
    const ownerName = owner?.full_name || owner?.email;
    if (ownerName) {
      ownerSuffix = ` milik ${ownerName}`;
    }
  }

  const labelText = targetToken?.label || id;
  await recordActivity(supabase, profile, {
    action: "revoke_api_token",
    entity_type: "api_token",
    entity_id: id,
    summary: `Mencabut perangkat Chrome "${labelText}"${ownerSuffix}`,
  });

  return NextResponse.json({ ok: true });
}
