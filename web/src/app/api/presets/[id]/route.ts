import { NextResponse } from "next/server";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!["admin", "recruiter"].includes(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Tidak memiliki izin menghapus preset." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const supabase = await createClient();
  const { error: dbErr } = await supabase
    .from("screening_presets")
    .delete()
    .eq("id", id);

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  invalidateWorkspaceCache();

  return NextResponse.json({ ok: true });
}
