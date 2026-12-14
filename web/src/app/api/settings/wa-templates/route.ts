import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { isAdminOrAbove } from "@/lib/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceWaSettings } from "@/lib/supabase/wa-settings";
import { normalizeWaSettings, WA_SETTINGS_PRESET_NAME } from "@/lib/wa-templates";

const WaSettingsSchema = z.object({
  app_name: z.string().trim().min(2).max(60).optional(),
  app_subtitle: z.string().trim().min(2).max(80).optional(),
  company_name: z.string().trim().min(2).max(120),
  default_city: z.string().trim().min(2).max(80).optional(),
  default_location: z.string().trim().min(2).max(200),
  timezone: z.enum(["WIB", "WITA", "WIT"]),
  default_interview_time: z.string().trim().regex(/^\d{1,2}:\d{2}$/).optional(),
  default_interview_duration_minutes: z.number().int().min(15).max(240).optional(),
  score_thresholds: z
    .object({
      strong: z.number().int().min(50).max(99),
      medium: z.number().int().min(10).max(90),
    })
    .optional(),
  reject_reasons: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  screening_question_templates: z
    .array(z.string().trim().min(1).max(200))
    .max(20)
    .optional(),
  scorecard_labels: z
    .object({
      communication: z.string().trim().min(1).max(40),
      technical: z.string().trim().min(1).max(40),
      attitude: z.string().trim().min(1).max(40),
      culture_fit: z.string().trim().min(1).max(40),
    })
    .optional(),
  templates: z.object({
    interview: z.string().trim().min(10).max(1500),
    test: z.string().trim().min(10).max(1500),
    reminder: z.string().trim().min(10).max(1500),
    reject: z.string().trim().min(10).max(1500),
    share_shortlist: z.string().trim().min(10).max(1500).optional(),
  }),
});

export async function GET() {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  const supabase = await createClient();
  const settings = await getWorkspaceWaSettings(supabase);
  return NextResponse.json({ ok: true, settings });
}

export async function PUT(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isAdminOrAbove(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya HR Admin yang dapat mengubah template WhatsApp." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = WaSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Format template WhatsApp tidak valid." },
      { status: 400 }
    );
  }

  const normalized = normalizeWaSettings(parsed.data);
  const supabase = await createClient();
  const writer = createAdminClient() || supabase;

  const { error: dbErr } = await writer
    .from("screening_presets")
    .upsert(
      {
        name: WA_SETTINGS_PRESET_NAME,
        criteria: normalized,
        created_by: profile.id,
      },
      { onConflict: "name" }
    );

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  await recordActivity(supabase, profile, {
    action: "update_wa_templates",
    entity_type: "settings",
    entity_id: WA_SETTINGS_PRESET_NAME,
    summary: `Memperbarui pengaturan workspace, standar skor & template WA (${normalized.timezone})`,
  });

  invalidateWorkspaceCache();
  revalidatePath("/settings");
  revalidatePath("/interviews");
  revalidatePath("/jobs");
  revalidatePath("/candidates");
  revalidatePath("/import");
  revalidatePath("/", "layout");

  return NextResponse.json({ ok: true, settings: normalized });
}
