import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { WA_SETTINGS_PRESET_NAME } from "@/lib/wa-templates";

const UpsertPresetSchema = z.object({
  name: z.string().trim().min(2, "Nama preset minimal 2 karakter.").max(80),
  criteria: z.record(z.string(), z.unknown()),
});

function isInternalPresetName(name: string): boolean {
  return name === WA_SETTINGS_PRESET_NAME || name.startsWith("__");
}

export async function GET() {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }

  const supabase = await createClient();
  const { data, error: dbErr } = await supabase
    .from("screening_presets")
    .select("id, name, criteria, created_at")
    .order("name", { ascending: true });

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: "Gagal memuat daftar preset." },
      { status: 500 }
    );
  }

  const presets = (data || []).filter(
    (item) => typeof item.name === "string" && !isInternalPresetName(item.name)
  );
  return NextResponse.json({ ok: true, presets });
}

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!["admin", "recruiter"].includes(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Anda tidak memiliki izin menyimpan preset." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = UpsertPresetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message || "Data preset tidak valid.",
      },
      { status: 400 }
    );
  }

  if (isInternalPresetName(parsed.data.name)) {
    return NextResponse.json(
      { ok: false, error: "Nama preset tidak diperbolehkan." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: preset, error: dbErr } = await supabase
    .from("screening_presets")
    .upsert(
      {
        name: parsed.data.name,
        criteria: parsed.data.criteria,
        created_by: profile.id,
      },
      { onConflict: "name" }
    )
    .select("id, name, criteria, created_at")
    .single();

  if (dbErr || !preset) {
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan preset screening." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, preset }, { status: 201 });
}

export async function DELETE(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!["admin", "recruiter"].includes(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Anda tidak memiliki izin menghapus preset." },
      { status: 403 }
    );
  }

  const id = new URL(request.url).searchParams.get("id") || "";
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json(
      { ok: false, error: "ID preset tidak valid." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("screening_presets")
    .select("id, name")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json(
      { ok: false, error: "Preset tidak ditemukan." },
      { status: 404 }
    );
  }

  if (isInternalPresetName(String(existing.name || ""))) {
    return NextResponse.json(
      { ok: false, error: "Preset sistem tidak dapat dihapus." },
      { status: 403 }
    );
  }

  const { error: delErr } = await supabase
    .from("screening_presets")
    .delete()
    .eq("id", id);

  if (delErr) {
    return NextResponse.json(
      { ok: false, error: "Gagal menghapus preset." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
