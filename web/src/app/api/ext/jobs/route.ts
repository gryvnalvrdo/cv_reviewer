import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyExtensionToken } from "@/lib/supabase/auth";
import { getAllowedJobIdsForUser } from "@/lib/supabase/job-access";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  const auth = await verifyExtensionToken(request.headers.get("authorization"));
  if (!auth.ok || !auth.profile) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status, headers: CORS_HEADERS }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi." },
      { status: 503, headers: CORS_HEADERS }
    );
  }

  const [{ data: jobs, error }, allowedJobIds] = await Promise.all([
    admin
      .from("jobs")
      .select("id, slug, title, department, location, status")
      .eq("status", "active")
      .order("created_at", { ascending: false }),
    getAllowedJobIdsForUser(auth.profile, admin),
  ]);

  if (error) {
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  const visibleJobs = allowedJobIds
    ? (jobs || []).filter((j) => allowedJobIds.has(String(j.id)))
    : jobs || [];

  return NextResponse.json(
    {
      ok: true,
      user: {
        full_name: auth.profile.full_name,
        role: auth.profile.role,
      },
      jobs: visibleJobs,
    },
    { headers: CORS_HEADERS }
  );
}
