import crypto from "node:crypto";

export interface ShortlistSharePayload {
  v: 1;
  j: string;
  ids: string[];
  exp: number;
  by: string;
  uid?: string;
}

export type ManagerDecision = "approve" | "consider" | "reject";

export const MANAGER_DECISION_LABEL: Record<ManagerDecision, string> = {
  approve: "Pilih untuk Interview",
  consider: "Pertimbangkan",
  reject: "Kurang Cocok",
};

export function formatManagerFeedbackNote(
  reviewerName: string,
  decision: ManagerDecision,
  comment: string
): string {
  const cleanName = reviewerName.trim() || "Manager";
  const cleanComment = comment.trim().replace(/\s+/g, " ");
  const label = MANAGER_DECISION_LABEL[decision];
  return cleanComment
    ? `[Review Manager] ${cleanName} · Keputusan: ${label} · Catatan: ${cleanComment}`
    : `[Review Manager] ${cleanName} · Keputusan: ${label}`;
}

export function parseManagerFeedbackNote(note: string): {
  reviewerName: string;
  decision: ManagerDecision;
  decisionLabel: string;
  comment: string;
} | null {
  if (!note || !note.startsWith("[Review Manager]")) return null;
  const body = note.slice("[Review Manager]".length).trim();
  const match = body.match(
    /^(.+?)\s*·\s*Keputusan:\s*([^·]+?)(?:\s*·\s*Catatan:\s*([\s\S]+))?$/
  );
  if (!match) return null;
  const reviewerName = match[1].trim();
  const decisionLabel = match[2].trim();
  const comment = (match[3] || "").trim();
  const decision: ManagerDecision =
    decisionLabel === MANAGER_DECISION_LABEL.approve
      ? "approve"
      : decisionLabel === MANAGER_DECISION_LABEL.reject
        ? "reject"
        : "consider";
  return {
    reviewerName,
    decision,
    decisionLabel,
    comment,
  };
}

function getShareSecret(): string {
  const configured =
    process.env.SHARE_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (configured && configured.trim()) {
    return configured.trim();
  }
  if (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    throw new Error(
      "SHARE_TOKEN_SECRET atau SUPABASE_SERVICE_ROLE_KEY wajib dikonfigurasi di environment production."
    );
  }
  return "dev-only-share-token-secret";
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
