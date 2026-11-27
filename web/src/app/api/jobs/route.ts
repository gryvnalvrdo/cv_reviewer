import { NextResponse } from "next/server";
import { z } from "zod";
import { recordActivity } from "@/lib/activity";
import { DEFAULT_CRITERIA, mergeCriteria } from "@/lib/constants";
import {
  mergeIntakeSettingsIntoCriteria,
  stripIntakeSettingsFromCriteria,
} from "@/lib/job-intake";
import { slugify } from "@/lib/normalize";
import { derivePublicApplyCode } from "@/lib/public-apply-code";
import { isHrRole } from "@/lib/roles";
import { suggestCriteriaDeterministic } from "@/lib/suggest-criteria";
import { getAuthenticatedProfile } from "@/lib/supabase/auth";
import { invalidateWorkspaceCache } from "@/lib/supabase/data-cache";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";
import { createClient } from "@/lib/supabase/server";

const ApplyFieldConfigSchema = z.object({
  enabled: z.boolean(),
  required: z.boolean(),
});

const ApplyFieldsInputSchema = z.object({
  phone: ApplyFieldConfigSchema.optional(),
  full_name: ApplyFieldConfigSchema.optional(),
  location: ApplyFieldConfigSchema.optional(),
  expected_salary: ApplyFieldConfigSchema.optional(),
  email: ApplyFieldConfigSchema.optional(),
});

const IntakeSettingsInputSchema = z.object({
  paused: z.boolean().optional(),
  closes_at: z.string().max(20).optional(),
  max_applicants: z.number().int().min(0).max(100_000).optional(),
  closed_message: z.string().max(400).optional(),
  show_other_jobs: z.boolean().optional(),
  apply_fields: ApplyFieldsInputSchema.optional(),
});

const CreateJobSchema = z.object({
  title: z.string().trim().min(2, "Nama lowongan minimal 2 karakter").max(120),
  slug: z.string().trim().max(80).optional(),
  department: z.string().trim().max(80).default(""),
  location: z.string().trim().max(100).default(""),
  description: z.string().trim().max(2000).default(""),
  status: z.enum(["active", "draft", "closed"]).default("active"),
  criteria: z.record(z.string(), z.unknown()).optional(),
  intake_settings: IntakeSettingsInputSchema.optional(),
  copy_criteria_from_job_id: z.string().uuid().optional(),
  auto_generate_criteria: z.boolean().optional(),
  screening_questions: z
    .array(
      z.object({
        id: z.string(),
        label: z.string().min(1).max(300),
        required: z.boolean().default(false),
      })
    )
    .max(15)
    .optional(),
});

export async function GET() {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }

  const supabase = await createClient();
  const [{ data: jobs, error: dbErr }, allowedJobIds] = await Promise.all([
    supabase
      .from("jobs")
      .select("*")
      .order("created_at", { ascending: false }),
    getAllowedJobIdsForUser(profile, supabase),
  ]);

  if (dbErr) {
    return NextResponse.json(
      { ok: false, error: dbErr.message },
      { status: 500 }
    );
  }

  const visibleJobs = allowedJobIds
    ? (jobs || []).filter((job) => allowedJobIds.has(String(job.id)))
    : jobs || [];

  return NextResponse.json({
    ok: true,
    jobs: visibleJobs.map((job) => ({
      ...job,
      public_apply_code: derivePublicApplyCode(String(job.id)),
    })),
  });
}

export async function POST(request: Request) {
  const { profile, error } = await getAuthenticatedProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error }, { status: 401 });
  }
  if (!isHrRole(profile.role)) {
    return NextResponse.json(
      { ok: false, error: "Hanya Admin atau Recruiter yang dapat membuat kotak lowongan." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateJobSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "Data lowongan tidak valid." },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const supabase = await createClient();
  let slug = slugify(input.slug || input.title);

  const { data: existing } = await supabase
    .from("jobs")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();

  if (existing) {
    slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  }

  let initialCriteria: Record<string, unknown> = input.criteria || {
    ...DEFAULT_CRITERIA,
  };
  if (!input.criteria && input.copy_criteria_from_job_id) {
    const { data: sourceJob } = await supabase
      .from("jobs")
      .select("criteria")
      .eq("id", input.copy_criteria_from_job_id)
      .maybeSingle();
    if (sourceJob?.criteria && typeof sourceJob.criteria === "object") {
      initialCriteria = stripIntakeSettingsFromCriteria(
        sourceJob.criteria as Record<string, unknown>
      );
    }
  } else if (!input.criteria && input.auto_generate_criteria !== false) {
    initialCriteria = mergeCriteria(
      suggestCriteriaDeterministic({
        title: input.title,
        department: input.department,
        location: input.location,
        description: input.description,
      })
    ) as unknown as Record<string, unknown>;
  }

  if (input.intake_settings) {
    initialCriteria = mergeIntakeSettingsIntoCriteria(
      initialCriteria,
      input.intake_settings
    );
  }

  const { data: job, error: insertErr } = await supabase
    .from("jobs")
    .insert({
      slug,
      title: input.title,
      department: input.department,
      location: input.location,
      description: input.description,
      status: input.status,
      criteria: initialCriteria,
      screening_questions: input.screening_questions || [],
      created_by: profile.id,
    })
    .select("*")
    .single();

  if (insertErr) {
    return NextResponse.json(
      { ok: false, error: insertErr.message },
      { status: 500 }
    );
  }

  invalidateWorkspaceCache(job.id);

  await recordActivity(supabase, profile, {
    action: "create_job",
    entity_type: "job",
    entity_id: job.id,
    summary: `Membuat kotak lowongan baru: ${job.title}`,
  });

  return NextResponse.json(
    {
      ok: true,
      job: {
        ...job,
        public_apply_code: derivePublicApplyCode(String(job.id)),
      },
    },
    { status: 201 }
  );
}
