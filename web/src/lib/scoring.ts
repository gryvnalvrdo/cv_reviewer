import { resolveCleanEducationField } from "./format";
import { untangleCandidateSections } from "./profile-sections";
import type {
  CandidateRecord,
  EvaluationReason,
  KnockoutCriterionKey,
  ScoredCandidate,
  ScreeningCriteria,
  WorkTypeInfo,
} from "./types";
import {
  DEFAULT_SCORE_THRESHOLDS,
  type ScoreThresholds,
} from "./wa-templates";

const KNOCKOUT_LABELS: Record<KnockoutCriterionKey, string> = {
  edu: "Pendidikan",
  location: "Lokasi",
  skill: "Skill",
  work: "Jabatan",
  exp_years: "Pengalaman",
  salary: "Gaji",
  age: "Usia",
  gender: "Gender",
  cert: "Sertifikat",
};

export const EDU_RANK: Record<string, number> = {
  Semua: 0,
  SMA: 1,
  SMK: 1,
  D1: 2,
  D2: 2,
  D3: 3,
  D4: 4,
  S1: 4,
  S2: 5,
  S3: 6,
};

export function detectEduLevel(eduText: string): number {
  if (!eduText) return 0;
  const t = eduText.toUpperCase();
  if (/\bS3\b|DOKTOR|PH\.?D|DOCTORATE/.test(t)) return 6;
  if (
    /\bS2\b|MAGISTER|MASTER|\bM\.?S\.?C?\b|\bM\.?A\.?\b|\bM\.?B\.?A\.?\b|\bM\.?M\.?\b|\bM\.?KOM\b/.test(
      t
    )
  ) {
    return 5;
  }
  if (
    /\bS1\b|\bD4\b|SARJANA|BACHELOR|\bB\.?S\.?C?\b|\bB\.?A\.?\b|\bB\.?ENG\b|\bS\.?KOM\b|\bS\.?E\.?\b|\bS\.?T\.?\b|\bS\.?AK\b|\bS\.?PSI\b|\bS\.?H\.?\b|\bS\.?SOS\b|\bS\.?PD\b/.test(
      t
    )
  ) {
    return 4;
  }
  if (/\bD3\b|DIPLOMA|ASSOCIATE|\bA\.?MD\b/.test(t)) return 3;
  if (/\bD1\b|\bD2\b/.test(t)) return 2;
  if (/\bSMA\b|\bSMK\b|SLTA|HIGH SCHOOL/.test(t)) return 1;
  return 0;
}

export function parseKeywords(
  input: string | string[] | null | undefined
): string[] {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.map((s) => String(s).trim()).filter(Boolean);
  }
  return String(input)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildKeywordRegex(kw: string, global = false): RegExp | null {
  const clean = String(kw || "").trim();
  if (!clean) return null;
  const esc = escapeRegExp(clean);
  const flags = global ? "gi" : "i";
  if (clean.length <= 4) {
    return new RegExp(`(?<![a-zA-Z0-9])(${esc})(?![a-zA-Z0-9])`, flags);
  }
  return new RegExp(
    `(?<![a-zA-Z0-9])((?:pe|per|pen|pem|peng|ber|ter|me|men|mem|meng|ke|se)?${esc}(?:an|kan|i|nya|s)?)\\b`,
    flags
  );
}

export function matchKeywordInText(text: string, kw: string): boolean {
  if (!text || !kw) return false;
  const re = buildKeywordRegex(kw, false);
  return re ? re.test(String(text)) : false;
}

export function stripCompanyNamesFromWork(
  pengalamanKerja: string,
  tabelPengalaman: string
): string {
  const lines = (pengalamanKerja || "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const companyLineRe =
    /^(PT\.?\s|CV\.?\s|UD\.?\s|KKP\s|KJPP\s|KAP\s|Bank\s|Koperasi\s|Yayasan\s|Toko\s|Kantor\s|Perumda\s|BUMN\s|RS\s|RSU\s|Klinik\s)/i;
  const filteredLines = lines.filter((ln) => !companyLineRe.test(ln));

  const tblLines = (tabelPengalaman || "")
    .split(/\n+/)
    .map((s) =>
      s
        .replace(/\s+di\s+(PT|CV|UD|Bank|Koperasi|Toko|Yayasan|KKP|KAP)\b.*$/i, "")
        .trim()
    )
    .filter(Boolean);

  return [...filteredLines, ...tblLines].join("\n");
}

export function parseActiveDays(terakhirAktif: string): number {
  if (!terakhirAktif) return 99;
  const t = terakhirAktif.toLowerCase();
  if (t.includes("baru saja") || t.includes("hari ini")) return 0;
  if (t.includes("sehari lalu") || /\b1\s*hari\b/.test(t)) return 1;
  const m = t.match(/(\d+)\s*hari/);
  if (m) return parseInt(m[1], 10);
  return 30;
}

export function detectWorkStatusAndType(cand: CandidateRecord): WorkTypeInfo {
  const workText = `${cand.pengalaman_kerja || ""}\n${cand.tabel_pengalaman || ""}`;
  const isCurrentlyWorking = /-\s*(Sekarang|Present)/i.test(workText);

  const lines = workText
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const hasAnyExp = Number(cand.pengalaman_tahun || 0) > 0 || lines.length > 0;
  const internRegex = /\b(Magang|Intern|Internship|PKL|KKN|Praktek Kerja)\b/i;

  const periodRe =
    /(?:Jan(?:uari|uary)?|Feb(?:ruari|ruary)?|Mar(?:et|ch)?|Apr(?:il)?|Mei|May|Jun(?:i|e)?|Jul(?:i|y)?|Agu(?:stus)?|Agt|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Okt(?:ober)?|Oct(?:ober)?|Nov(?:ember)?|Des(?:ember)?|Dec(?:ember)?)[\s'’./-]*\d{2,4}/i;
  const periodLines = lines.filter((l) => periodRe.test(l));
  let hasFulltime = false;
  const hasIntern = internRegex.test(workText);

  if (periodLines.length > 0) {
    for (let i = 0; i < lines.length; i++) {
      if (periodRe.test(lines[i])) {
        const chunk = [lines[i - 1] || "", lines[i], lines[i + 1] || ""].join(" ");
        if (!internRegex.test(chunk)) {
          hasFulltime = true;
        }
      }
    }
  } else if (hasAnyExp && !hasIntern) {
    hasFulltime = true;
  }

  const infoTambahan = (cand.informasi_tambahan || "").toLowerCase();
  const claimsUnder1YearInField =
    /kurang dari 1 tahun|tidak memiliki pengalaman/i.test(infoTambahan);
  const hasDetailedWork = (cand.pengalaman_kerja || "").length >= 200;
  const hasCertificate = Boolean((cand.sertifikat || "").trim());
  const activeDays = parseActiveDays(cand.terakhir_aktif);

  let qualityPoints = 0;
  if (hasDetailedWork) qualityPoints += 1;
  if (hasCertificate) qualityPoints += 1;
  if (!claimsUnder1YearInField && Number(cand.pengalaman_tahun || 0) >= 1) {
    qualityPoints += 1;
  }
  if (activeDays <= 1) qualityPoints += 1;

  return {
    isCurrentlyWorking,
    hasFulltime,
    hasIntern,
    onlyIntern: hasIntern && !hasFulltime,
    claimsUnder1YearInField,
    hasDetailedWork,
    hasCertificate,
    activeDays,
    qualityPoints,
  };
}

export function evaluateCandidate(
  rawCand: CandidateRecord,
  crit: ScreeningCriteria
): {
  score: number;
  reasons: EvaluationReason[];
  wtInfo: WorkTypeInfo;
  allPassed: boolean;
  maxPoints: number;
  knockoutFailed: boolean;
  failedRequiredLabels: string[];
} {
  const untangled = untangleCandidateSections(rawCand);
  const cand: CandidateRecord = untangled.wasUntangled
    ? {
        ...rawCand,
        pendidikan: untangled.education,
        pengalaman_kerja: untangled.experience,
        tabel_pengalaman: untangled.experience,
        sertifikat: untangled.certificates,
        organisasi: untangled.organizations,
        tentang_saya: untangled.about,
        skill_kriteria:
          untangled.extraSkills.length > 0
            ? [rawCand.skill_kriteria, ...untangled.extraSkills]
                .filter(Boolean)
                .join(", ")
            : rawCand.skill_kriteria,
      }
    : rawCand;

  let earnedPoints = 0;
  let maxPoints = 0;
  const reasons: EvaluationReason[] = [];
  const w = crit.weights;
  const wtInfo = detectWorkStatusAndType(cand);
  const requiredSet = new Set<KnockoutCriterionKey>(
    crit.required_criteria || []
  );

  const fullBlob = [
    cand.nama,
    cand.lokasi,
    cand.tabel_pengalaman,
    cand.tabel_pendidikan,
    cand.tentang_saya,
    cand.pengalaman_kerja,
    cand.pendidikan,
    cand.skill_kriteria,
    cand.preferensi_kerja,
    cand.sertifikat,
    cand.organisasi,
    cand.informasi_tambahan,
  ]
    .join(" \n ")
    .toLowerCase();

  const resolvedEdu = untangled.education || resolveCleanEducationField(cand);
  const eduLines = resolvedEdu
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const firstThreeEdu = eduLines.slice(0, 3).join(" ");
  const extraEduLines =
    detectEduLevel(firstThreeEdu) === 0 && eduLines.length > 3
      ? eduLines
          .slice(3)
          .filter((line) => detectEduLevel(line) > 0)
          .slice(0, 3)
      : [];
  const rawEduLines = [...eduLines.slice(0, 3), ...extraEduLines].join(" ");
  const eduText = `${cand.tabel_pendidikan || ""} ${rawEduLines}`.trim();
  const majorFirstLine = (cand.tabel_pendidikan || resolvedEdu)
    .split(/\n+/)[0]
    .trim();

  if (
    (crit.min_education_level && crit.min_education_level !== "Semua") ||
    crit.edu_keywords.length > 0
  ) {
    const weight = Number(w.edu ?? 35);
    maxPoints += weight;
    const reqRank = EDU_RANK[crit.min_education_level] || 0;
    const candRank = detectEduLevel(eduText);
    const levelOk = reqRank === 0 || candRank >= reqRank;
    const matchedEduKw = crit.edu_keywords.filter((k) =>
      matchKeywordInText(eduText, k)
    );
    const kwOk = crit.edu_keywords.length === 0 || matchedEduKw.length > 0;

    if (levelOk && kwOk) {
      earnedPoints += weight;
      reasons.push({
        passed: true,
        criterionKey: "edu",
        required: requiredSet.has("edu"),
        text: `[+${weight}] Pendidikan: ${
          matchedEduKw.join(", ") || crit.min_education_level
        }`,
      });
    } else if (levelOk && crit.edu_keywords.length > 0) {
      const half = Math.round(weight * 0.35);
      earnedPoints += half;
      reasons.push({
        passed: false,
        criterionKey: "edu",
        required: requiredSet.has("edu"),
        text: `[+${half}/${weight}] Jurusan berbeda (${majorFirstLine || "Tidak diisi"})`,
      });
    } else {
      reasons.push({
        passed: false,
        criterionKey: "edu",
        required: requiredSet.has("edu"),
        text: `[0/${weight}] Pendidikan belum sesuai (${majorFirstLine || "Tidak diisi"})`,
      });
    }
  }

  if (crit.location_keywords.length > 0 || crit.max_distance_km > 0) {
    const weight = Number(w.location ?? 25);
    maxPoints += weight;
    const domMatch =
      crit.location_keywords.length === 0 ||
      crit.location_keywords.some((k) =>
        matchKeywordInText(cand.lokasi || "", k)
      );
    const prefMatch =
      crit.location_keywords.length === 0 ||
      crit.location_keywords.some((k) =>
        matchKeywordInText(cand.preferensi_kerja || "", k)
      );
    const hasLocKeywords = crit.location_keywords.length > 0;
    const locMatch = hasLocKeywords
      ? crit.location_mode === "domicile"
        ? domMatch
        : domMatch || prefMatch
      : true;
    const distMissing =
      crit.max_distance_km > 0 &&
      (cand.jarak_km === null || cand.jarak_km === undefined);
    const distMatch =
      crit.max_distance_km <= 0 ||
      (!distMissing && Number(cand.jarak_km) <= crit.max_distance_km);

    if (distMissing && !hasLocKeywords) {
      reasons.push({
        passed: false,
        criterionKey: "location",
        required: requiredSet.has("location"),
        text: `[0/${weight}] Jarak belum dicantumkan di CV`,
      });
    } else if (locMatch && distMatch) {
      earnedPoints += weight;
      if (domMatch) {
        reasons.push({
          passed: true,
          criterionKey: "location",
          required: requiredSet.has("location"),
          text: `[+${weight}] Lokasi Domisili: ${cand.lokasi || "Tidak diisi"}`,
        });
      } else {
        reasons.push({
          passed: true,
          criterionKey: "location",
          required: requiredSet.has("location"),
          text: `[+${weight}] Preferensi Lokasi cocok (Domisili: ${
            cand.lokasi || "Tidak diisi"
          })`,
        });
      }
    } else if (distMissing && locMatch) {
      reasons.push({
        passed: false,
        criterionKey: "location",
        required: requiredSet.has("location"),
        text: `[0/${weight}] Jarak belum dicantumkan di CV (${cand.lokasi || "Tidak diisi"})`,
      });
    } else if ((hasLocKeywords && locMatch) || (crit.max_distance_km > 0 && distMatch)) {
      const half = Math.round(weight * 0.5);
      earnedPoints += half;
      reasons.push({
        passed: false,
        criterionKey: "location",
        required: requiredSet.has("location"),
        text: `[+${half}/${weight}] Lokasi sebagian cocok: ${cand.lokasi || "Tidak diisi"}`,
      });
    } else {
      reasons.push({
        passed: false,
        criterionKey: "location",
        required: requiredSet.has("location"),
        text: `[0/${weight}] Di luar lokasi: ${cand.lokasi || "Tidak diisi"}`,
      });
    }
  }

  if (crit.skill_keywords.length > 0) {
    const weight = Number(w.skill ?? 20);
    maxPoints += weight;
    const skillSource = `${cand.skill_kriteria || ""} ${
      cand.informasi_tambahan || ""
    } ${cand.tentang_saya || ""} ${cand.pengalaman_kerja || ""} ${
      cand.sertifikat || ""
    }`;

    const matchedSkills: string[] = [];
    const missingSkills: string[] = [];
    for (const item of crit.skill_keywords) {
      const alternatives = item
        .split("/")
        .map((s) => s.trim())
        .filter(Boolean);
      const foundAlt = alternatives.find((alt) =>
        matchKeywordInText(skillSource, alt)
      );
      if (foundAlt) matchedSkills.push(foundAlt);
      else missingSkills.push(item);
    }

    const skillPassed =
      crit.skill_mode === "all"
        ? matchedSkills.length === crit.skill_keywords.length
        : matchedSkills.length > 0;

    const pts =
      crit.skill_mode === "any"
        ? skillPassed
          ? weight
          : 0
        : Math.round(
            weight * (matchedSkills.length / crit.skill_keywords.length)
          );
    earnedPoints += pts;

    if (skillPassed) {
      const modeLabel = crit.skill_mode === "all" ? "AND" : "OR";
      reasons.push({
        passed: true,
        criterionKey: "skill",
        required: requiredSet.has("skill"),
        text: `[+${pts}/${weight}] Skill (${modeLabel}) cocok: ${matchedSkills.join(
          ", "
        )}`,
      });
    } else {
      reasons.push({
        passed: false,
        criterionKey: "skill",
        required: requiredSet.has("skill"),
        text: `[+${pts}/${weight}] Skill kurang: belum ada '${missingSkills.join(
          ", "
        )}'`,
      });
    }
  }

  if (crit.work_keywords.length > 0) {
    const weight = Number(w.work ?? 15);
    maxPoints += weight;
    const cleanWork = stripCompanyNamesFromWork(
      cand.pengalaman_kerja,
      cand.tabel_pengalaman
    );
    const matchedWork = crit.work_keywords.filter((k) =>
      matchKeywordInText(cleanWork, k)
    );
    const missingWork = crit.work_keywords.filter(
      (k) => !matchKeywordInText(cleanWork, k)
    );
    const workPassed =
      crit.work_mode === "all"
        ? matchedWork.length === crit.work_keywords.length
        : matchedWork.length > 0;

    if (workPassed) {
      const pts = Math.round(
        weight * (matchedWork.length / crit.work_keywords.length)
      );
      const fullPts = crit.work_mode === "any" ? weight : pts;
      earnedPoints += fullPts;
      reasons.push({
        passed: true,
        criterionKey: "work",
        required: requiredSet.has("work"),
        text: `[+${fullPts}/${weight}] Jabatan/Tugas Kerja: ${matchedWork.join(
          ", "
        )}`,
      });
    } else {
      reasons.push({
        passed: false,
        criterionKey: "work",
        required: requiredSet.has("work"),
        text: `[0/${weight}] Jabatan/Tugas belum memuat: ${missingWork.join(
          ", "
        )}`,
      });
    }
  }

  if (crit.min_exp_years > 0) {
    const weight = Number(w.exp_years ?? 15);
    maxPoints += weight;
    const exp = Number(cand.pengalaman_tahun || 0);
    if (exp >= crit.min_exp_years) {
      earnedPoints += weight;
      reasons.push({
        passed: true,
        criterionKey: "exp_years",
        required: requiredSet.has("exp_years"),
        text: `[+${weight}] Lama Pengalaman: ${
          cand.pengalaman_raw || `${exp} thn`
        }`,
      });
    } else {
      const pts = exp > 0 ? Math.round(weight * (exp / crit.min_exp_years)) : 0;
      earnedPoints += pts;
      reasons.push({
        passed: false,
        criterionKey: "exp_years",
        required: requiredSet.has("exp_years"),
        text: `[+${pts}/${weight}] Pengalaman ${
          cand.pengalaman_raw || `${exp} thn`
        } (< ${crit.min_exp_years} thn)`,
      });
    }
  }

  if (crit.exp_type && crit.exp_type !== "Semua") {
    const weight = Number(w.exp_type ?? 15);
    maxPoints += weight;
    if (crit.exp_type === "Fulltime") {
      if (wtInfo.hasFulltime) {
        earnedPoints += weight;
        reasons.push({
          passed: true,
          text: `[+${weight}] Punya pengalaman Fulltime (Nonmagang)`,
        });
      } else {
        reasons.push({
          passed: false,
          text: `[0/${weight}] Pengalaman baru sebatas Magang/Intern`,
        });
      }
    } else if (crit.exp_type === "Intern") {
      if (wtInfo.onlyIntern || wtInfo.hasIntern) {
        earnedPoints += weight;
        reasons.push({
          passed: true,
          text: `[+${weight}] Pengalaman Magang / Fresh Grad`,
        });
      } else {
        reasons.push({
          passed: false,
          text: `[0/${weight}] Bukan kategori Magang`,
        });
      }
    }
  }

  if (crit.work_status && crit.work_status !== "Semua") {
    const weight = Number(w.work_status ?? 15);
    maxPoints += weight;
    if (crit.work_status === "SiapKerja") {
      if (!wtInfo.isCurrentlyWorking) {
        earnedPoints += weight;
        reasons.push({
          passed: true,
          text: `[+${weight}] Siap Kerja Segera (Tidak sedang bekerja)`,
        });
      } else {
        reasons.push({
          passed: false,
          text: `[0/${weight}] Masih aktif bekerja ('Sekarang')`,
        });
      }
    } else if (crit.work_status === "MasihBekerja") {
      if (wtInfo.isCurrentlyWorking) {
        earnedPoints += weight;
        reasons.push({
          passed: true,
          text: `[+${weight}] Masih aktif bekerja ('Sekarang')`,
        });
      } else {
        reasons.push({
          passed: false,
          text: `[0/${weight}] Saat ini sedang tidak bekerja`,
        });
      }
    }
  }

  if (crit.max_salary_rp > 0) {
    const weight = Number(w.salary ?? 10);
    maxPoints += weight;
    if (!cand.gaji_rp || cand.gaji_rp <= 0) {
      reasons.push({
        passed: false,
        criterionKey: "salary",
        required: requiredSet.has("salary"),
        text: `[0/${weight}] Gaji belum dicantumkan di CV`,
      });
    } else if (cand.gaji_rp <= crit.max_salary_rp) {
      earnedPoints += weight;
      reasons.push({
        passed: true,
        criterionKey: "salary",
        required: requiredSet.has("salary"),
        text: `[+${weight}] Gaji ${cand.gaji_raw || "Sesuai"} (<= Rp ${(
          crit.max_salary_rp / 1e6
        ).toFixed(1)} Jt)`,
      });
    } else {
      reasons.push({
        passed: false,
        criterionKey: "salary",
        required: requiredSet.has("salary"),
        text: `[0/${weight}] Gaji ${cand.gaji_raw} (> Rp ${(
          crit.max_salary_rp / 1e6
        ).toFixed(1)} Jt)`,
      });
    }
  }

  if (crit.min_age > 0 || crit.max_age > 0) {
    const weight = Number(w.age ?? 10);
    maxPoints += weight;
    const age = Number(cand.usia || 0);
    if (!age || age <= 0) {
      reasons.push({
        passed: false,
        criterionKey: "age",
        required: requiredSet.has("age"),
        text: `[0/${weight}] Usia belum dicantumkan di CV`,
      });
    } else {
      const okMin = !crit.min_age || age >= crit.min_age;
      const okMax = !crit.max_age || age <= crit.max_age;
      if (okMin && okMax) {
        earnedPoints += weight;
        reasons.push({
          passed: true,
          criterionKey: "age",
          required: requiredSet.has("age"),
          text: `[+${weight}] Usia ${age} thn`,
        });
      } else {
        reasons.push({
          passed: false,
          criterionKey: "age",
          required: requiredSet.has("age"),
          text: `[0/${weight}] Usia ${age} thn`,
        });
      }
    }
  }

  if (crit.gender && crit.gender !== "Semua") {
    const weight = Number(w.gender ?? 10);
    maxPoints += weight;
    if (!cand.gender) {
      reasons.push({
        passed: false,
        criterionKey: "gender",
        required: requiredSet.has("gender"),
        text: `[0/${weight}] Gender belum dicantumkan di CV`,
      });
    } else if (cand.gender.toLowerCase() === crit.gender.toLowerCase()) {
      earnedPoints += weight;
      reasons.push({
        passed: true,
        criterionKey: "gender",
        required: requiredSet.has("gender"),
        text: `[+${weight}] Gender: ${cand.gender}`,
      });
    } else {
      reasons.push({
        passed: false,
        criterionKey: "gender",
        required: requiredSet.has("gender"),
        text: `[0/${weight}] Gender: ${cand.gender}`,
      });
    }
  }

  if (crit.cert_keywords.length > 0) {
    const weight = Number(w.cert ?? 10);
    maxPoints += weight;
    const certSource = `${cand.sertifikat || ""} ${cand.skill_kriteria || ""}`;
    const matchedCert = crit.cert_keywords.filter((k) =>
      matchKeywordInText(certSource, k)
    );
    if (matchedCert.length > 0) {
      earnedPoints += weight;
      reasons.push({
        passed: true,
        criterionKey: "cert",
        required: requiredSet.has("cert"),
        text: `[+${weight}] Sertifikat: ${matchedCert.join(", ")}`,
      });
    } else {
      reasons.push({
        passed: false,
        criterionKey: "cert",
        required: requiredSet.has("cert"),
        text: `[0/${weight}] Belum ada sertifikat yang diminta`,
      });
    }
  }

  if (crit.active_status && crit.active_status !== "Semua") {
    const weight = Number(w.active ?? 10);
    maxPoints += weight;
    const maxDays = Number(crit.active_status);
    if (wtInfo.activeDays <= maxDays) {
      earnedPoints += weight;
      reasons.push({
        passed: true,
        text: `[+${weight}] Keaktifan: ${cand.terakhir_aktif || "Aktif"}`,
      });
    } else {
      reasons.push({
        passed: false,
        text: `[0/${weight}] Kurang aktif (${
          cand.terakhir_aktif || "Tidak diketahui"
        })`,
      });
    }
  }

  if (crit.quality_filter && crit.quality_filter !== "Semua") {
    const weight = 15;
    maxPoints += weight;
    if (crit.quality_filter === "ExpBidang1Thn") {
      if (!wtInfo.claimsUnder1YearInField) {
        earnedPoints += weight;
        reasons.push({
          passed: true,
          text: `[+${weight}] Pengalaman bidang ini >= 1 thn (Jawaban HRD)`,
        });
      } else {
        reasons.push({
          passed: false,
          text: `[0/${weight}] Jawaban HRD mengaku pengalaman bidang ini < 1 thn`,
        });
      }
    } else if (crit.quality_filter === "DetailedOnly") {
      if (wtInfo.hasDetailedWork || wtInfo.hasCertificate) {
        earnedPoints += weight;
        reasons.push({
          passed: true,
          text: `[+${weight}] Profil punya deskripsi tugas lengkap / sertifikat`,
        });
      } else {
        reasons.push({
          passed: false,
          text: `[0/${weight}] Deskripsi tugas kerja kosong & tanpa sertifikat`,
        });
      }
    }
  }

  for (const rule of crit.custom_rules || []) {
    const keywords = parseKeywords(rule.keywords);
    if (keywords.length === 0) continue;
    const weight = Number(rule.weight ?? 15);
    maxPoints += weight;
    const targetText =
      rule.field === "all"
        ? fullBlob
        : String(
            (cand as unknown as Record<string, unknown>)[rule.field] || ""
          );
    const matched = keywords.filter((k) => matchKeywordInText(targetText, k));

    let rulePassed = false;
    if (rule.mode === "any") rulePassed = matched.length > 0;
    else if (rule.mode === "all") rulePassed = matched.length === keywords.length;
    else if (rule.mode === "not") rulePassed = matched.length === 0;

    if (rulePassed) {
      earnedPoints += weight;
      reasons.push({
        passed: true,
        text: `[+${weight}] ${rule.label}: Cocok ${
          matched.length ? `(${matched.join(", ")})` : ""
        }`,
      });
    } else {
      reasons.push({
        passed: false,
        text: `[0/${weight}] ${rule.label}: Belum terpenuhi`,
      });
    }
  }

  const finalScore =
    maxPoints > 0
      ? Math.min(100, Math.round((earnedPoints / maxPoints) * 100))
      : 100;
  const allPassed = reasons.every((r) => r.passed);
  const failedRequiredLabels = reasons
    .filter((r) => r.required && !r.passed && r.criterionKey)
    .map((r) => KNOCKOUT_LABELS[r.criterionKey!]);
  const knockoutFailed = failedRequiredLabels.length > 0;
  return {
    score: finalScore,
    reasons,
    wtInfo,
    allPassed,
    maxPoints,
    knockoutFailed,
    failedRequiredLabels,
  };
}

export type ViewScoreMode =
  | "weighted70"
  | "strict"
  | "med"
  | "all"
  | "shortlisted"
  | "talent_pool";

export function hasActiveScoringCriteria(crit: ScreeningCriteria): boolean {
  const w = crit.weights;
  if (
    ((crit.min_education_level && crit.min_education_level !== "Semua") ||
      crit.edu_keywords.length > 0) &&
    Number(w.edu ?? 35) > 0
  ) {
    return true;
  }
  if (
    (crit.location_keywords.length > 0 || crit.max_distance_km > 0) &&
    Number(w.location ?? 25) > 0
  ) {
    return true;
  }
  if (crit.skill_keywords.length > 0 && Number(w.skill ?? 20) > 0) return true;
  if (crit.work_keywords.length > 0 && Number(w.work ?? 15) > 0) return true;
  if (crit.min_exp_years > 0 && Number(w.exp_years ?? 15) > 0) return true;
  if (
    crit.exp_type &&
    crit.exp_type !== "Semua" &&
    Number(w.exp_type ?? 15) > 0
  ) {
    return true;
  }
  if (
    crit.work_status &&
    crit.work_status !== "Semua" &&
    Number(w.work_status ?? 15) > 0
  ) {
    return true;
  }
  if (crit.max_salary_rp > 0 && Number(w.salary ?? 10) > 0) return true;
  if ((crit.min_age > 0 || crit.max_age > 0) && Number(w.age ?? 10) > 0) {
    return true;
  }
  if (crit.gender && crit.gender !== "Semua" && Number(w.gender ?? 10) > 0) {
    return true;
  }
  if (crit.cert_keywords.length > 0 && Number(w.cert ?? 10) > 0) return true;
  if (
    crit.active_status &&
    crit.active_status !== "Semua" &&
    Number(w.active ?? 10) > 0
  ) {
    return true;
  }
  if (crit.quality_filter && crit.quality_filter !== "Semua") return true;
  return (crit.custom_rules || []).some(
    (r) => parseKeywords(r.keywords).length > 0 && Number(r.weight ?? 15) > 0
  );
}

export function hasAnyScoreAtLeast(
  candidates: CandidateRecord[],
  crit: ScreeningCriteria,
  threshold: number
): boolean {
  if (!hasActiveScoringCriteria(crit)) return false;
  for (const c of candidates) {
    if (evaluateCandidate(c, crit).score >= threshold) {
      return true;
    }
  }
  return false;
}

export function rankAndFilterCandidates(
  candidates: CandidateRecord[],
  crit: ScreeningCriteria,
  options?: {
    viewMode?: ViewScoreMode;
    quickQuery?: string;
    platformFilter?: string;
    stageFilter?: string;
    applyTopN?: boolean;
    scoreThresholds?: ScoreThresholds;
  }
): {
  allScored: ScoredCandidate[];
  filtered: ScoredCandidate[];
  activeMaxPoints: number;
  passedWeightedCount: number;
  perfect100Count: number;
} {
  let activeMaxPoints = 0;
  const allScored: ScoredCandidate[] = candidates
    .map((c) => {
      const ev = evaluateCandidate(c, crit);
      activeMaxPoints = ev.maxPoints;
      return {
        ...c,
        score: ev.score,
        reasons: ev.reasons,
        wtInfo: ev.wtInfo,
        allPassed: ev.allPassed,
        maxPoints: ev.maxPoints,
        knockoutFailed: ev.knockoutFailed,
        failedRequiredLabels: ev.failedRequiredLabels,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.allPassed !== a.allPassed) {
        return (b.allPassed ? 1 : 0) - (a.allPassed ? 1 : 0);
      }
      const qA = a.wtInfo?.qualityPoints || 0;
      const qB = b.wtInfo?.qualityPoints || 0;
      if (qB !== qA) return qB - qA;
      const expDiff =
        (Number(b.pengalaman_tahun) || 0) - (Number(a.pengalaman_tahun) || 0);
      if (expDiff !== 0) return expDiff;
      const distA =
        a.jarak_km !== null && a.jarak_km !== undefined
          ? Number(a.jarak_km)
          : 999;
      const distB =
        b.jarak_km !== null && b.jarak_km !== undefined
          ? Number(b.jarak_km)
          : 999;
      if (distA !== distB) return distA - distB;
      const salA = Number(a.gaji_rp) || 999999999;
      const salB = Number(b.gaji_rp) || 999999999;
      return salA - salB;
    });

  const strongThreshold =
    options?.scoreThresholds?.strong ?? DEFAULT_SCORE_THRESHOLDS.strong;
  const mediumThreshold =
    options?.scoreThresholds?.medium ?? DEFAULT_SCORE_THRESHOLDS.medium;

  const passedWeightedCount = allScored.filter(
    (c) => c.score >= strongThreshold
  ).length;
  const perfect100Count = allScored.filter((c) => c.allPassed).length;

  const viewMode = options?.viewMode || "all";
  const q = (options?.quickQuery || "").trim().toLowerCase();
  const plat = options?.platformFilter || "all";
  const stg = options?.stageFilter || "all";

  let filtered = allScored.filter((c) => {
    if (viewMode === "weighted70" && c.score < strongThreshold) return false;
    if (viewMode === "strict" && !c.allPassed) return false;
    if (viewMode === "med" && c.score < mediumThreshold) return false;
    if (viewMode === "shortlisted" && !c.shortlisted) return false;
    if (viewMode === "talent_pool" && !c.talent_pool) return false;
    if (plat !== "all") {
      const hasSecondary = (c.secondary_sources || []).includes(plat);
      if (c.source_platform !== plat && !hasSecondary) return false;
    }
    if (stg !== "all" && c.stage !== stg) return false;
    if (q) {
      const hay = [
        c.nama,
        c.email,
        c.phone,
        c.lokasi,
        c.pendidikan,
        c.tabel_pendidikan,
        c.pengalaman_kerja,
        c.tabel_pengalaman,
        c.skill_kriteria,
        c.organisasi,
        c.sertifikat,
        c.informasi_tambahan,
        c.tentang_saya,
        c.ai_summary,
      ]
        .join(" ")
        .toLowerCase();
      const tokens = q.split(/\s+/).filter(Boolean);
      if (!tokens.every((t) => hay.includes(t))) return false;
    }
    return true;
  });

  if (options?.applyTopN && crit.top_n > 0) {
    filtered = filtered.slice(0, crit.top_n);
  }

  return {
    allScored,
    filtered,
    activeMaxPoints,
    passedWeightedCount,
    perfect100Count,
  };
}

export function getActiveHighlightKeywords(
  crit: ScreeningCriteria,
  quickQuery = ""
): string[] {
  const queryTokens = quickQuery
    .trim()
    .split(/\s+/)
    .filter((s) => s.length >= 2);
  const rawList: string[] = [
    ...(crit.location_keywords || []),
    ...(crit.edu_keywords || []),
    ...(crit.skill_keywords || []),
    ...(crit.work_keywords || []),
    ...(crit.cert_keywords || []),
    ...queryTokens,
  ];
  for (const r of crit.custom_rules || []) {
    if (r.mode !== "not") {
      rawList.push(...parseKeywords(r.keywords));
    }
  }
  const tokens: string[] = [];
  for (const item of rawList) {
    const parts = String(item)
      .split("/")
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    for (const p of parts) {
      if (!tokens.some((t) => t.toLowerCase() === p.toLowerCase())) {
        tokens.push(p);
      }
    }
  }
  return tokens.sort((a, b) => b.length - a.length);
}

export function splitHighlightSegments(
  text: string,
  keywords: string[]
): Array<{ text: string; highlight: boolean }> {
  if (!text) return [];
  if (!keywords || keywords.length === 0) {
    return [{ text, highlight: false }];
  }

  const parts: string[] = [];
  for (const k of keywords) {
    const clean = String(k || "").trim();
    if (!clean) continue;
    const esc = escapeRegExp(clean);
    if (clean.length <= 4) {
      parts.push(`(?<![a-zA-Z0-9])${esc}(?![a-zA-Z0-9])`);
    } else {
      parts.push(
        `(?<![a-zA-Z0-9])(?:pe|per|pen|pem|peng|ber|ter|me|men|mem|meng|ke|se)?${esc}(?:an|kan|i|nya|s)?\\b`
      );
    }
  }

  if (parts.length === 0) return [{ text, highlight: false }];
  const re = new RegExp(`(${parts.join("|")})`, "gi");
  const segments: Array<{ text: string; highlight: boolean }> = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = re.exec(text)) !== null) {
    if (match[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    if (match.index > lastIndex) {
      segments.push({
        text: text.slice(lastIndex, match.index),
        highlight: false,
      });
    }
    segments.push({ text: match[0], highlight: true });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), highlight: false });
  }
  return segments;
}
