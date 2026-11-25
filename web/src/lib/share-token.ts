import crypto from "node:crypto";

export interface ShortlistSharePayload {
  v: 1;
  j: string;
  ids: string[];
  exp: number;
  by: string;
}

function getShareSecret(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    "cv-reviewer-share-fallback-secret"
  );
}

function signEncodedPayload(encoded: string): Buffer {
  return crypto
    .createHmac("sha256", getShareSecret())
    .update(encoded)
    .digest();
}

export function createShortlistShareToken(
  payload: Omit<ShortlistSharePayload, "v">
): string {
  const full: ShortlistSharePayload = { v: 1, ...payload };
  const encoded = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = signEncodedPayload(encoded).toString("base64url");
  return `${encoded}.${sig}`;
}

export function verifyShortlistShareToken(
  token: string
):
  | { ok: true; payload: ShortlistSharePayload }
  | { ok: false; error: string } {
  const parts = String(token || "").split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, error: "Tautan review shortlist tidak valid." };
  }
  const [encoded, sigB64] = parts;
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sigB64, "base64url");
  } catch {
    return { ok: false, error: "Format tanda tangan tautan tidak valid." };
  }
  const expectedSig = signEncodedPayload(encoded);
  if (
    actualSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(actualSig, expectedSig)
  ) {
    return { ok: false, error: "Tautan tidak dikenali atau sudah dimodifikasi." };
  }

  let parsed: ShortlistSharePayload;
  try {
    parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as ShortlistSharePayload;
  } catch {
    return { ok: false, error: "Isi tautan tidak dapat dibaca." };
  }

  if (
    parsed.v !== 1 ||
    !parsed.j ||
    !Array.isArray(parsed.ids) ||
    parsed.ids.length === 0 ||
    typeof parsed.exp !== "number"
  ) {
    return { ok: false, error: "Struktur tautan shortlist tidak lengkap." };
  }

  if (parsed.exp <= Date.now()) {
    return {
      ok: false,
      error: "Masa aktif tautan review shortlist ini sudah berakhir.",
    };
  }

  return { ok: true, payload: parsed };
}
