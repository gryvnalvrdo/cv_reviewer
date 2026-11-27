import { createAdminClient } from "@/lib/supabase/admin";

interface BucketEntry {
  hits: number;
  resetAt: number;
}

const buckets = new Map<string, BucketEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  const entry = buckets.get(key);

  if (buckets.size > 5000) {
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) {
        buckets.delete(k);
      }
    }
  }

  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { hits: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSec: 0 };
  }

  if (entry.hits >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.hits += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - entry.hits),
    retryAfterSec: 0,
  };
}

export async function checkRateLimitPersistent(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const admin = createAdminClient();
  if (!admin) {
    return checkRateLimit(key, limit, windowMs);
  }

  try {
    const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
    const { data, error } = await admin.rpc("check_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });

    if (error || !Array.isArray(data) || data.length === 0) {
      return checkRateLimit(key, limit, windowMs);
    }

    const row = data[0] as {
      allowed?: boolean;
      remaining?: number;
      retry_after_sec?: number;
    };

    return {
      allowed: Boolean(row.allowed),
      remaining: Math.max(0, Number(row.remaining ?? 0)),
      retryAfterSec: Math.max(0, Number(row.retry_after_sec ?? 0)),
    };
  } catch {
    return checkRateLimit(key, limit, windowMs);
  }
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}
