import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateJobIntakeStatus,
  extractJobIntakeSettings,
  formatRelativeAppliedTime,
  mergeIntakeSettingsIntoCriteria,
  normalizeJobIntakeSettings,
  stripIntakeSettingsFromCriteria,
} from "../job-intake";
import { validateFileMagicBytes } from "../normalize";

describe("job QR intake controls & image CV validation", () => {
  it("evaluates open, paused, deadline_passed, quota_reached, closed, and draft states cleanly", () => {
    const base = normalizeJobIntakeSettings({});
    const now = new Date("2026-11-26T10:00:00+08:00");

    assert.equal(
      evaluateJobIntakeStatus({
        jobStatus: "active",
        intakeSettings: base,
        applicantCount: 5,
        now,
        timezone: "WITA",
      }).accepting,
      true
    );

    const paused = evaluateJobIntakeStatus({
      jobStatus: "active",
      intakeSettings: { ...base, paused: true },
      applicantCount: 5,
      now,
      timezone: "WITA",
    });
    assert.equal(paused.accepting, false);
    assert.equal(paused.reason, "paused");
    assert.equal(paused.badgeLabel, "QR Ditutup");

    const beforeDeadline = evaluateJobIntakeStatus({
      jobStatus: "active",
      intakeSettings: { ...base, closes_at: "2026-11-26" },
      applicantCount: 5,
      now: new Date("2026-11-26T23:58:00+08:00"),
      timezone: "WITA",
    });
    assert.equal(beforeDeadline.accepting, true);
    assert.equal(beforeDeadline.deadlineLabel, "26 Nov 2026");

    const afterDeadline = evaluateJobIntakeStatus({
      jobStatus: "active",
      intakeSettings: { ...base, closes_at: "2026-11-26" },
      applicantCount: 5,
      now: new Date("2026-11-27T00:01:00+08:00"),
      timezone: "WITA",
    });
    assert.equal(afterDeadline.accepting, false);
    assert.equal(afterDeadline.reason, "deadline_passed");

    const quotaFull = evaluateJobIntakeStatus({
      jobStatus: "active",
      intakeSettings: { ...base, max_applicants: 50 },
      applicantCount: 50,
      now,
      timezone: "WITA",
    });
    assert.equal(quotaFull.accepting, false);
    assert.equal(quotaFull.reason, "quota_reached");

    const closed = evaluateJobIntakeStatus({
      jobStatus: "closed",
      intakeSettings: base,
      applicantCount: 10,
      now,
      timezone: "WITA",
    });
    assert.equal(closed.accepting, false);
    assert.equal(closed.reason, "job_closed");

    const draft = evaluateJobIntakeStatus({
      jobStatus: "draft",
      intakeSettings: base,
      applicantCount: 0,
      now,
      timezone: "WITA",
    });
    assert.equal(draft.accepting, false);
    assert.equal(draft.reason, "draft");
  });

  it("preserves criteria while merging intake settings and strips intake_settings on job duplication", () => {
    const merged = mergeIntakeSettingsIntoCriteria(
      { min_education_level: "S1", skill_keywords: ["Excel"] },
      { closes_at: "2026-12-15", max_applicants: 100, show_other_jobs: true }
    );
    assert.equal(merged.min_education_level, "S1");
    assert.deepEqual(merged.skill_keywords, ["Excel"]);

    const extracted = extractJobIntakeSettings(merged);
    assert.equal(extracted.closes_at, "2026-12-15");
    assert.equal(extracted.max_applicants, 100);
    assert.equal(extracted.show_other_jobs, true);
    assert.equal(extracted.paused, false);

    const duplicatedCriteria = stripIntakeSettingsFromCriteria(merged);
    assert.equal(duplicatedCriteria.min_education_level, "S1");
    assert.equal("intake_settings" in duplicatedCriteria, false);
  });

  it("validates JPG, PNG, and WebP CV magic bytes and rejects spoofed image uploads", () => {
    const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const jpgRes = validateFileMagicBytes(jpgBuf, "image/jpeg", "cv.jpg");
    assert.equal(jpgRes.ok, true);
    if (jpgRes.ok) {
      assert.equal(jpgRes.ext, "jpg");
      assert.equal(jpgRes.contentType, "image/jpeg");
    }

    const pngBuf = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]);
    const pngRes = validateFileMagicBytes(pngBuf, "image/png", "cv.png");
    assert.equal(pngRes.ok, true);
    if (pngRes.ok) {
      assert.equal(pngRes.ext, "png");
    }

    const webpBuf = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const webpRes = validateFileMagicBytes(webpBuf, "image/webp", "cv.webp");
    assert.equal(webpRes.ok, true);
    if (webpRes.ok) {
      assert.equal(webpRes.ext, "webp");
    }

    const spoofRes = validateFileMagicBytes(
      Buffer.from("not-an-image"),
      "image/jpeg",
      "fake.jpg"
    );
    assert.equal(spoofRes.ok, false);
  });

  it("formats relative applicant arrival timestamps cleanly", () => {
    const now = new Date("2026-11-26T16:00:00Z");
    assert.equal(
      formatRelativeAppliedTime("2026-11-26T15:59:30Z", now),
      "Baru saja"
    );
    assert.equal(
      formatRelativeAppliedTime("2026-11-26T15:40:00Z", now),
      "20 menit lalu"
    );
    assert.equal(
      formatRelativeAppliedTime("2026-11-26T12:00:00Z", now),
      "4 jam lalu"
    );
    assert.equal(
      formatRelativeAppliedTime("2026-11-25T10:00:00Z", now),
      "Kemarin"
    );
  });
});
