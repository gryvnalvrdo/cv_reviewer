import type { SupabaseClient } from "@supabase/supabase-js";
import { BLACKLIST_TAG, addBlacklistTag } from "../blacklist";
import { isSalaryOnlyText, normalizePhone } from "../normalize";
import type { CandidateRecord } from "../types";

export interface UpsertSummary {
  inserted: number;
  merged: number;
  ids: string[];
}

export const EXISTING_DEDUP_SELECT =
  "id, external_key, dedup_hash, source_platform, secondary_sources, talent_tags, email, phone, usia, gender, lokasi, jarak_km, gaji_raw, gaji_rp, pengalaman_raw, pengalaman_tahun, tentang_saya, pengalaman_kerja, tabel_pengalaman, pendidikan, tabel_pendidikan, skill_kriteria, skills_list, preferensi_kerja, sertifikat, organisasi, informasi_tambahan, profil_lengkap_raw, ai_summary, cv_file_path";

type IncomingCandidate = Omit<
  CandidateRecord,
  "id" | "created_at" | "updated_at"
>;

const FILLABLE_FIELDS: Array<keyof IncomingCandidate> = [
  "email",
  "phone",
  "usia",
  "gender",
  "lokasi",
  "jarak_km",
  "gaji_raw",
  "gaji_rp",
  "pengalaman_raw",
  "pengalaman_tahun",
  "tentang_saya",
  "pengalaman_kerja",
  "tabel_pengalaman",
  "pendidikan",
  "tabel_pendidikan",
  "skill_kriteria",
  "skills_list",
  "preferensi_kerja",
  "sertifikat",
  "organisasi",
  "informasi_tambahan",
  "profil_lengkap_raw",
  "ai_summary",
  "cv_file_path",
];

const jobLocks = new Map<string, Promise<unknown>>();

function withJobLock<T>(jobId: string, task: () => Promise<T>): Promise<T> {
  const prev = jobLocks.get(jobId) || Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  const tail = next.finally(() => {
    if (jobLocks.get(jobId) === tail) {
      jobLocks.delete(jobId);
    }
  });
  jobLocks.set(jobId, tail);
  return next;
}

function isFieldEmpty(val: unknown): boolean {
  return (
    val === null ||
    val === undefined ||
    val === "" ||
    val === 0 ||
    (Array.isArray(val) && val.length === 0)
  );
}

export function shouldReplaceMergeField(
  field: keyof IncomingCandidate,
  cur: unknown,
  nextVal: unknown
): boolean {
  if (isFieldEmpty(nextVal)) return false;
  if (isFieldEmpty(cur)) return true;

  if (
    (field === "pengalaman_kerja" || field === "tabel_pengalaman") &&
    typeof cur === "string" &&
    isSalaryOnlyText(cur) &&
    typeof nextVal === "string" &&
    !isSalaryOnlyText(nextVal)
  ) {
    return true;
  }

  if (
    (field === "pengalaman_kerja" ||
      field === "profil_lengkap_raw" ||
      field === "pendidikan" ||
      field === "tentang_saya" ||
      field === "skill_kriteria") &&
    typeof cur === "string" &&
    typeof nextVal === "string" &&
    nextVal.trim().length > cur.trim().length + 40
  ) {
    return true;
  }

  if (
    field === "skills_list" &&
    Array.isArray(cur) &&
    Array.isArray(nextVal) &&
    nextVal.length > cur.length
  ) {
    return true;
  }

  return false;
}

export function buildMergePatch(
  existing: CandidateRecord,
  item: IncomingCandidate
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  let changed = false;

  const secondaryList = existing.secondary_sources || [];
  if (
    item.source_platform &&
    item.source_platform !== existing.source_platform &&
    !secondaryList.includes(item.source_platform)
  ) {
    patch.secondary_sources = [...secondaryList, item.source_platform];
    changed = true;
  }

  for (const field of FILLABLE_FIELDS) {
    const cur = existing[field];
    const nextVal = item[field];
    if (shouldReplaceMergeField(field, cur, nextVal)) {
      patch[field] = nextVal;
      changed = true;
    }
  }

  return changed ? patch : null;
}

function mergeIncomingPair(
  base: IncomingCandidate,
  extra: IncomingCandidate
): IncomingCandidate {
  const nextSecondary = [...(base.secondary_sources || [])];
  if (
    extra.source_platform &&
    extra.source_platform !== base.source_platform &&
    !nextSecondary.includes(extra.source_platform)
  ) {
    nextSecondary.push(extra.source_platform);
  }

  const merged: Record<string, unknown> = {
    ...base,
    secondary_sources: nextSecondary,
  };
  for (const field of FILLABLE_FIELDS) {
    if (shouldReplaceMergeField(field, merged[field], extra[field])) {
      merged[field] = extra[field];
    }
  }
  return merged as IncomingCandidate;
}

function deduplicateBatch(incoming: IncomingCandidate[]): IncomingCandidate[] {
  const deduped: IncomingCandidate[] = [];
  const byExt = new Map<string, number>();
  const byHash = new Map<string, number>();

  for (const item of incoming) {
    const idx =
      (item.external_key ? byExt.get(item.external_key) : undefined) ??
      (item.dedup_hash ? byHash.get(item.dedup_hash) : undefined);

    if (idx !== undefined) {
      deduped[idx] = mergeIncomingPair(deduped[idx], item);
    } else {
      const nextIdx = deduped.length;
      deduped.push(item);
      if (item.external_key) byExt.set(item.external_key, nextIdx);
      if (item.dedup_hash) byHash.set(item.dedup_hash, nextIdx);
    }
  }

  return deduped;
}

function isUniqueConflict(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === "23505" || /duplicate key/i.test(err.message || "");
}

async function resolveConflictWithExisting(
  supabase: SupabaseClient,
  jobId: string,
  row: Record<string, unknown>
): Promise<string> {
  const extKey = typeof row.external_key === "string" ? row.external_key : "";
  const hash = typeof row.dedup_hash === "string" ? row.dedup_hash : "";

  let existing: CandidateRecord | null = null;
  if (extKey) {
    const { data } = await supabase
      .from("candidates")
      .select(EXISTING_DEDUP_SELECT)
      .eq("job_id", jobId)
      .eq("external_key", extKey)
      .maybeSingle();
    existing = (data as CandidateRecord | null) || null;
  }
  if (!existing && hash) {
    const { data } = await supabase
      .from("candidates")
      .select(EXISTING_DEDUP_SELECT)
      .eq("job_id", jobId)
      .eq("dedup_hash", hash)
      .maybeSingle();
    existing = (data as CandidateRecord | null) || null;
  }

  if (!existing) {
    throw new Error("Terjadi bentrok data kandidat yang tidak dapat digabungkan.");
  }

  const patch = buildMergePatch(existing, row as unknown as IncomingCandidate);
  if (patch) {
    const { error: upErr } = await supabase
      .from("candidates")
      .update(patch)
      .eq("id", existing.id);
    if (upErr) {
      throw new Error(upErr.message);
    }
  }

  return existing.id;
}

export async function isCandidateMatchBlacklisted(
  supabase: SupabaseClient,
  params: { dedupHash?: string; phone?: string; email?: string }
): Promise<boolean> {
  const hash = String(params.dedupHash || "").trim();
  const phone = normalizePhone(String(params.phone || ""));
  const email = String(params.email || "").trim().toLowerCase();
  if (!hash && phone.length < 9 && !email.includes("@")) {
    return false;
  }

  const { data: blacklistedRows } = await supabase
    .from("candidates")
    .select("dedup_hash, phone, email")
    .contains("talent_tags", [BLACKLIST_TAG]);

  for (const bl of blacklistedRows || []) {
    if (hash && String(bl.dedup_hash || "") === hash) return true;
    const blPhone = normalizePhone(String(bl.phone || ""));
    if (phone.length >= 9 && blPhone === phone) return true;
    const blEmail = String(bl.email || "").trim().toLowerCase();
    if (email.includes("@") && blEmail === email) return true;
  }
  return false;
}

export function upsertCandidatesWithDedup(
  supabase: SupabaseClient,
  jobId: string,
  incoming: IncomingCandidate[],
  createdBy: string | null
): Promise<UpsertSummary> {
  return withJobLock(jobId, async () => {
    let inserted = 0;
    let merged = 0;
    const ids: string[] = [];

    const batch = deduplicateBatch(incoming);
    if (batch.length === 0) {
      return { inserted, merged, ids };
    }

    const rowMap = new Map<string, CandidateRecord>();
    if (batch.length <= 20) {
      const extKeys = Array.from(
        new Set(batch.map((i) => i.external_key).filter((k): k is string => Boolean(k)))
      );
      const hashes = Array.from(
        new Set(batch.map((i) => i.dedup_hash).filter((h): h is string => Boolean(h)))
      );

      const lookups: Array<PromiseLike<{ data: unknown[] | null }>> = [];
      if (extKeys.length > 0) {
        lookups.push(
          supabase
            .from("candidates")
            .select(EXISTING_DEDUP_SELECT)
            .eq("job_id", jobId)
            .in("external_key", extKeys)
        );
      }
      if (hashes.length > 0) {
        lookups.push(
          supabase
            .from("candidates")
            .select(EXISTING_DEDUP_SELECT)
            .eq("job_id", jobId)
            .in("dedup_hash", hashes)
        );
      }
      if (lookups.length > 0) {
        const results = await Promise.all(lookups);
        for (const res of results) {
          for (const row of (res.data || []) as CandidateRecord[]) {
            rowMap.set(row.id, row);
          }
        }
      }
    } else {
      const { data: allRows } = await supabase
        .from("candidates")
        .select(EXISTING_DEDUP_SELECT)
        .eq("job_id", jobId);
      for (const row of (allRows || []) as CandidateRecord[]) {
        rowMap.set(row.id, row);
      }
    }

    const byExternalKey = new Map<string, CandidateRecord>();
    const byDedupHash = new Map<string, CandidateRecord>();

    for (const row of rowMap.values()) {
      if (row.external_key) byExternalKey.set(row.external_key, row);
      if (row.dedup_hash && !byDedupHash.has(row.dedup_hash)) {
        byDedupHash.set(row.dedup_hash, row);
      }
    }

    const toInsert: Array<Record<string, unknown>> = [];

    for (const item of batch) {
      const existing =
        (item.external_key ? byExternalKey.get(item.external_key) : undefined) ||
        (item.dedup_hash ? byDedupHash.get(item.dedup_hash) : undefined) ||
        null;

      if (existing) {
        const patch = buildMergePatch(existing, item);
        if (patch) {
          const { error: upErr } = await supabase
            .from("candidates")
            .update(patch)
            .eq("id", existing.id);
          if (upErr) {
            throw new Error(upErr.message);
          }
          Object.assign(existing, patch);
        }
        merged++;
        ids.push(existing.id);
      } else {
        toInsert.push({
          ...item,
          job_id: jobId,
          created_by: createdBy,
        });
      }
    }

    if (toInsert.length > 0) {
      const hashes = Array.from(
        new Set(
          toInsert
            .map((r) => String(r.dedup_hash || ""))
            .filter(Boolean)
        )
      );
      const phones = Array.from(
        new Set(
          toInsert
            .map((r) => normalizePhone(String(r.phone || "")))
            .filter((p) => p.length >= 9)
        )
      );
      const emails = Array.from(
        new Set(
          toInsert
            .map((r) => String(r.email || "").trim().toLowerCase())
            .filter((e) => e.includes("@"))
        )
      );

      const { data: blacklistedRows } = await supabase
        .from("candidates")
        .select("dedup_hash, phone, email")
        .contains("talent_tags", [BLACKLIST_TAG]);

      if (blacklistedRows && blacklistedRows.length > 0) {
        const blHashes = new Set<string>();
        const blPhones = new Set<string>();
        const blEmails = new Set<string>();

        for (const bl of blacklistedRows) {
          const h = String(bl.dedup_hash || "");
          if (h && hashes.includes(h)) blHashes.add(h);
          const p = normalizePhone(String(bl.phone || ""));
          if (p.length >= 9 && phones.includes(p)) blPhones.add(p);
          const e = String(bl.email || "").trim().toLowerCase();
          if (e && emails.includes(e)) blEmails.add(e);
        }

        for (const row of toInsert) {
          const rowHash = String(row.dedup_hash || "");
          const rowPhone = normalizePhone(String(row.phone || ""));
          const rowEmail = String(row.email || "").trim().toLowerCase();
          if (
            (rowHash && blHashes.has(rowHash)) ||
            (rowPhone.length >= 9 && blPhones.has(rowPhone)) ||
            (rowEmail && blEmails.has(rowEmail))
          ) {
            row.talent_tags = addBlacklistTag(
              row.talent_tags as string[] | undefined
            );
          }
        }
      }
    }

    for (let i = 0; i < toInsert.length; i += 50) {
      const chunk = toInsert.slice(i, i + 50);
      const { data: createdRows, error } = await supabase
        .from("candidates")
        .insert(chunk)
        .select("id");

      if (!error && createdRows) {
        inserted += createdRows.length;
        for (const row of createdRows) {
          ids.push(row.id);
        }
        continue;
      }

      if (error && isUniqueConflict(error)) {
        for (const row of chunk) {
          const { data: singleCreated, error: singleErr } = await supabase
            .from("candidates")
            .insert(row)
            .select("id")
            .single();

          if (!singleErr && singleCreated) {
            inserted++;
            ids.push(singleCreated.id);
          } else if (isUniqueConflict(singleErr)) {
            const mergedId = await resolveConflictWithExisting(
              supabase,
              jobId,
              row
            );
            merged++;
            ids.push(mergedId);
          } else if (singleErr) {
            throw new Error(singleErr.message);
          }
        }
        continue;
      }

      if (error) {
        throw new Error(error.message);
      }
    }

    return { inserted, merged, ids };
  });
}
