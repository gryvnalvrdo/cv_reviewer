import crypto from "node:crypto";

const APPLY_CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const APPLY_CODE_LENGTH = 12;

function getApplyLinkSecret(): string {
  const configured =
    process.env.APPLY_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (configured && configured.trim()) {
    return configured.trim();
  }
  if (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    throw new Error(
      "APPLY_LINK_SECRET atau SUPABASE_SERVICE_ROLE_KEY wajib dikonfigurasi di environment production."
    );
  }
  return "dev-only-apply-link-secret";
}

export function derivePublicApplyCode(jobId: string): string {
  const digest = crypto
    .createHmac("sha256", getApplyLinkSecret())
    .update(`public-apply-v1:${jobId}`)
    .digest();
  let code = "";
  for (let i = 0; i < APPLY_CODE_LENGTH; i++) {
    code += APPLY_CODE_ALPHABET[digest[i] % APPLY_CODE_ALPHABET.length];
  }
  return code;
}

export function verifyPublicApplyCode(
  jobId: string,
  candidateCode: string
): boolean {
  const normalized = candidateCode.trim().toLowerCase();
  if (!/^[a-z0-9]{12}$/.test(normalized)) {
    return false;
  }
  const expected = derivePublicApplyCode(jobId);
  return crypto.timingSafeEqual(
    Buffer.from(normalized, "utf8"),
    Buffer.from(expected, "utf8")
  );
}

export function findJobByPublicApplyCode<T extends { id: string }>(
  jobs: T[],
  rawCode: string
): T | null {
  for (const job of jobs) {
    if (verifyPublicApplyCode(job.id, rawCode)) {
      return job;
    }
  }
  return null;
}
