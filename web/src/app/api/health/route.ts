import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    supabaseConfigured: Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ),
    adminKeyConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    aiConfigured:
      process.env.ENABLE_AI_GATEWAY === "true" &&
      Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN),
  });
}
