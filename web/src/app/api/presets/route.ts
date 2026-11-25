import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";

const PresetSchema = z.object({
  name: z.string().trim().min(2).max(120),
  criteria: z.record(z.string(), z.unknown()),
});

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!["admin", "recruiter"].includes(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Admin atau Recruiter yang dapat menyimpan preset." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = PresetSchema.safeParse(body);
  if (!parsed.success || parsed.data.name.startsWith("__system_")) {
    return NextResponse.json(
      { ok: false, error: "Nama atau kriteria preset tidak valid." },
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
    .select("*")
    .single();

  if (!dbErr) invalidateWorkspaceCache();

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, preset });
}
