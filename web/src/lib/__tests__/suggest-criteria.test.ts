import test from "node:test";
import assert from "node:assert/strict";
import { suggestCriteriaDeterministic } from "../suggest-criteria";

test("suggestCriteriaDeterministic extracts location, education, skills, role, and salary from job text", () => {
  const result = suggestCriteriaDeterministic({
    title: "Finance & Accounting",
    department: "Finance",
    location: "Halmahera Tidore dan Ternate",
    description:
      "Minimal S1 Akuntansi, pengalaman 2 tahun, menguasai Excel dan Accurate, gaji maksimal Rp 5 jt.",
  });

  assert.equal(result.min_education_level, "S1");
  assert.ok(result.edu_keywords.includes("Akuntansi"));
  assert.deepEqual(result.location_keywords, ["Halmahera Tidore", "Ternate"]);
  assert.ok(result.skill_keywords.includes("Excel"));
  assert.ok(result.skill_keywords.includes("Accurate"));
  assert.ok(result.work_keywords.includes("Finance"));
  assert.ok(result.work_keywords.includes("Accounting"));
  assert.equal(result.min_exp_years, 2);
  assert.equal(result.max_salary_rp, 5_000_000);
});
