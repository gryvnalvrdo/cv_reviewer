import crypto from "node:crypto";
import { cache } from "react";
import { createClient } from "./server";
import { createAdminClient } from "./admin";
import type { Profile, UserRole } from "../types";

const PROFILE_TTL_MS = 30_000;
const PROFILE_STORE_KEY = Symbol.for("cv_reviewer.profile_cache");

function getProfileCache(): Map<string, { profile: Profile; expiresAt: number }> {
  const g = globalThis as Record<
    symbol,
    Map<string, { profile: Profile; expiresAt: number }> | undefined
  >;
  if (!g[PROFILE_STORE_KEY]) {
    g[PROFILE_STORE_KEY] = new Map();
  }
  return g[PROFILE_STORE_KEY]!;
}

export function invalidateProfileCache(userId?: string) {
  const profileCache = getProfileCache();
  if (userId) {
    profileCache.delete(userId);
  } else {
    profileCache.clear();
  }
}

function normalizeRole(raw: unknown): UserRole {
  return raw === "admin" ? "admin" : "recruiter";
}

function normalizeProfileRow(row: Record<string, unknown>): Profile {
  return {
    id: String(row.id),
    email: String(row.email || ""),
    full_name: String(row.full_name || ""),
    role: normalizeRole(row.role),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at || new Date().toISOString()),
  };
}

export const getSessionProfile = cache(async (): Promise<{
  profile: Profile | null;
  error?: string;
}> => {
  const supabase = await createClient();
  const { data: claimsData, error: claimsErr } = await supabase.auth.getClaims();
  const sub = claimsData?.claims?.sub as string | undefined;

  if (claimsErr || !sub) {
    return { profile: null, error: "Sesi login tidak valid atau telah berakhir." };
  }

  const profileCache = getProfileCache();
  const cached = profileCache.get(sub);
  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.profile.is_active) {
      return { profile: null, error: "Akun HR Anda sedang dinonaktifkan." };
    }
    return { profile: cached.profile };
  }

  const { data: profileRow, error: profErr } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active, created_at")
    .eq("id", sub)
    .maybeSingle();

  if (profErr || !profileRow) {
    const claimEmail = String(claimsData?.claims?.email || "");
    const fallback: Profile = {
      id: sub,
      email: claimEmail,
      full_name: (claimEmail || "HR").split("@")[0],
      role: "recruiter",
      is_active: true,
      created_at: new Date().toISOString(),
    };
    return { profile: fallback };
  }

  const profile = normalizeProfileRow(profileRow as Record<string, unknown>);
  profileCache.set(sub, { profile, expiresAt: Date.now() + PROFILE_TTL_MS });

  if (!profile.is_active) {
    return { profile: null, error: "Akun HR Anda sedang dinonaktifkan." };
  }

  return { profile };
});

export const getAuthenticatedProfile = cache(async (): Promise<{
  profile: Profile | null;
  error?: string;
}> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { profile: null, error: "Sesi login tidak valid atau telah berakhir." };
  }

  const profileCache = getProfileCache();
  const cached = profileCache.get(user.id);
  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.profile.is_active) {
      return { profile: null, error: "Akun HR Anda sedang dinonaktifkan." };
    }
    return { profile: cached.profile };
  }

  const { data: profileRow, error: profError } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active, created_at")
    .eq("id", user.id)
    .maybeSingle();

  if (profError || !profileRow) {
    return {
      profile: {
        id: user.id,
        email: user.email || "",
        full_name:
          (user.user_metadata?.full_name as string | undefined) ||
          (user.email || "HR").split("@")[0],
        role: "recruiter",
        is_active: true,
        created_at: user.created_at,
      },
    };
  }

  const profile = normalizeProfileRow(profileRow as Record<string, unknown>);
  profileCache.set(user.id, { profile, expiresAt: Date.now() + PROFILE_TTL_MS });

  if (!profile.is_active) {
    return { profile: null, error: "Akun HR Anda sedang dinonaktifkan." };
  }

  return { profile };
});

export function hashApiToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function verifyExtensionToken(
  authHeader: string | null
): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  profile?: Profile;
  tokenId?: string;
}> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      status: 401,
      error: "Header Authorization Bearer token diperlukan.",
    };
  }

  const rawToken = authHeader.slice(7).trim();
  if (!rawToken.startsWith("cvr_") || rawToken.length < 20) {
    return { ok: false, status: 401, error: "Format token ekstensi tidak valid." };
  }

  const admin = createAdminClient();
  if (!admin) {
    return {
      ok: false,
      status: 503,
      error:
        "Server belum dikonfigurasi dengan SUPABASE_SERVICE_ROLE_KEY untuk validasi token ekstensi.",
    };
  }

  const tokenHash = hashApiToken(rawToken);
  const { data: tokenRow, error } = await admin
    .from("api_tokens")
    .select("id, user_id, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error || !tokenRow || tokenRow.revoked_at) {
    return {
      ok: false,
      status: 401,
      error: "API token tidak valid atau sudah dicabut.",
    };
  }

  const { data: profileRow } = await admin
    .from("profiles")
    .select("id, email, full_name, role, is_active, created_at")
    .eq("id", tokenRow.user_id)
    .maybeSingle();

  if (!profileRow || !profileRow.is_active || !["admin", "recruiter"].includes(profileRow.role)) {
    return {
      ok: false,
      status: 403,
      error: "Akun pemilik token tidak memiliki izin mengimpor kandidat.",
    };
  }

  await admin
    .from("api_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", tokenRow.id);

  return {
    ok: true,
    status: 200,
    profile: normalizeProfileRow(profileRow as Record<string, unknown>),
    tokenId: tokenRow.id,
  };
}