import { z } from "zod";
import { parseSalaryRp } from "@/lib/normalize";

export const SuggestedCriteriaSchema = z.object({
  min_education_level: z.enum(["Semua", "SMA", "D3", "S1", "S2"]),
  edu_keywords: z.array(z.string().trim().min(1).max(40)).max(8),
  location_keywords: z.array(z.string().trim().min(1).max(40)).max(6),
  skill_keywords: z.array(z.string().trim().min(1).max(40)).max(12),
  work_keywords: z.array(z.string().trim().min(1).max(40)).max(8),
  cert_keywords: z.array(z.string().trim().min(1).max(40)).max(6),
  min_exp_years: z.number().min(0).max(20),
  max_salary_rp: z.number().min(0).max(200_000_000),
  min_age: z.number().int().min(0).max(65),
  max_age: z.number().int().min(0).max(65),
  gender: z.enum(["Semua", "Perempuan", "Laki-laki"]),
});

export type SuggestedCriteria = z.infer<typeof SuggestedCriteriaSchema>;

const KNOWN_SKILLS = [
  "Excel",
  "Microsoft Word",
  "Google Sheets",
  "Accurate",
  "Zahir",
  "SAP",
  "ERP",
  "Brevet",
  "Pajak",
  "POS",
  "CRM",
  "Customer Service",
  "Komunikasi",
  "Leadership",
  "SQL",
  "PostgreSQL",
  "Golang",
  "TypeScript",
  "JavaScript",
  "React",
  "Next.js",
  "Docker",
  "Linux",
  "Canva",
  "Photoshop",
  "Digital Marketing",
  "Meta Ads",
  "TikTok",
];

const KNOWN_MAJORS = [
  "Akuntansi",
  "Keuangan",
  "Manajemen",
  "Ekonomi",
  "Administrasi",
  "Informatika",
  "Sistem Informasi",
  "Ilmu Komputer",
  "Komunikasi",
  "Psikologi",
  "Hukum",
];

function extractTokens(
  source: string,
  dictionary: string[],
  limit: number
): string[] {
  const lower = source.toLowerCase();
  const hits: string[] = [];
  for (const item of dictionary) {
    if (lower.includes(item.toLowerCase()) && !hits.includes(item)) {
      hits.push(item);
      if (hits.length >= limit) break;
    }
  }
  return hits;
}

export function suggestCriteriaDeterministic(job: {
  title: string;
  department: string;
  location: string;
  description: string;
}): SuggestedCriteria {
  const fullText = `${job.title}\n${job.department}\n${job.location}\n${job.description}`;
  const upper = fullText.toUpperCase();

  let minEducation: SuggestedCriteria["min_education_level"] = "Semua";
  if (/\bS2\b|MAGISTER|MASTER/.test(upper)) minEducation = "S2";
  else if (/\bS1\b|\bD4\b|SARJANA|BACHELOR/.test(upper)) minEducation = "S1";
  else if (/\bD3\b|DIPLOMA/.test(upper)) minEducation = "D3";
  else if (/\bSMA\b|\bSMK\b|SLTA/.test(upper)) minEducation = "SMA";

  const locationKeywords = (job.location || "")
    .split(/[,/]|\bdan\b/i)
    .map((part) => part.trim())
    .filter((part) => part.length >= 3)
    .slice(0, 6);

  const expMatch = fullText.match(/(\d+(?:[.,]\d+)?)\s*(?:tahun|thn)/i);
  const minExpYears = expMatch
    ? Math.min(20, Number(expMatch[1].replace(",", ".")) || 0)
    : 0;

  const salaryMatch = fullText.match(/Rp\.?\s*[\d.,]+\s*(?:jt|juta|rb|ribu)?/i);
  const maxSalaryRp = salaryMatch ? parseSalaryRp(salaryMatch[0]) : 0;

  let minAge = 0;
  let maxAge = 0;
  const ageRange = fullText.match(
    /(?:usia|umur)\s*(\d{2})\s*(?:-|s\.?d\.?|hingga)\s*(\d{2})/i
  );
  if (ageRange) {
    minAge = Number(ageRange[1]) || 0;
    maxAge = Number(ageRange[2]) || 0;
  } else {
    const ageMaxMatch = fullText.match(
      /(?:maksimal|maks\.?)\s*(?:usia|umur)?\s*(\d{2})\s*(?:tahun|thn)/i
    );
    if (ageMaxMatch) maxAge = Number(ageMaxMatch[1]) || 0;
  }

  let gender: SuggestedCriteria["gender"] = "Semua";
  if (
    /\b(wanita|perempuan)\b/i.test(fullText) &&
    !/\b(pria|laki-laki)\b/i.test(fullText)
  ) {
    gender = "Perempuan";
  } else if (
    /\b(pria|laki-laki)\b/i.test(fullText) &&
    !/\b(wanita|perempuan)\b/i.test(fullText)
  ) {
    gender = "Laki-laki";
  }

  const workKeywords = (job.title || "")
    .split(/[\s/,&-]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !/^(dan|atau|for|and|staf|staff)$/i.test(w))
    .slice(0, 6);

  const certKeywords = /\bbrevet\b/i.test(fullText) ? ["Brevet"] : [];

  return {
    min_education_level: minEducation,
    edu_keywords: extractTokens(fullText, KNOWN_MAJORS, 6),
    location_keywords: locationKeywords,
    skill_keywords: extractTokens(fullText, KNOWN_SKILLS, 10),
    work_keywords: workKeywords,
    cert_keywords: certKeywords,
    min_exp_years: minExpYears,
    max_salary_rp: maxSalaryRp,
    min_age: minAge,
    max_age: maxAge,
    gender,
  };
}
