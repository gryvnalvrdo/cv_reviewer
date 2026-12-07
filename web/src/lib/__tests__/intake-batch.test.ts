import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_BATCH_GAP_MS,
  detectLatestIntakeBatch,
  formatBatchTimestamp,
  formatSinceDateLabel,
  getCandidateArrivalMs,
  matchesIntakeDateFilter,
  parseSinceCutoffMs,
} from "../intake-batch";

describe("intake batch & arrival date helpers", () => {
  it("isolates a newer intake batch separated by more than 2 hours", () => {
    const base = new Date(2026, 11, 7, 11, 0, 0, 0).getTime();
    const candidates = [
      { applied_at: new Date(base).toISOString() },
      { applied_at: new Date(base - 30 * 60_000).toISOString() },
      { applied_at: new Date(base - 75 * 60_000).toISOString() },
      {
        applied_at: new Date(
          base - 75 * 60_000 - DEFAULT_BATCH_GAP_MS - 60_000
        ).toISOString(),
      },
      { applied_at: new Date(base - 5 * 86_400_000).toISOString() },
    ];

    const info = detectLatestIntakeBatch(candidates);
    assert.equal(info.hasDistinctBatch, true);
    assert.equal(info.totalCount, 3);
    assert.equal(info.latestMs, base);
    assert.equal(info.cutoffMs, base - 75 * 60_000);
  });

  it("returns hasDistinctBatch false when empty or within a single cluster", () => {
    const emptyInfo = detectLatestIntakeBatch([]);
    assert.equal(emptyInfo.hasDistinctBatch, false);
    assert.equal(emptyInfo.cutoffMs, null);
    assert.equal(emptyInfo.totalCount, 0);

    const base = new Date(2026, 11, 7, 11, 0, 0, 0).getTime();
    const singleCluster = detectLatestIntakeBatch([
      { applied_at: new Date(base).toISOString() },
      { applied_at: new Date(base - 20 * 60_000).toISOString() },
      { applied_at: new Date(base - 90 * 60_000).toISOString() },
    ]);
    assert.equal(singleCluster.hasDistinctBatch, false);
    assert.equal(singleCluster.totalCount, 3);
    assert.equal(singleCluster.cutoffMs, base - 90 * 60_000);
  });

  it("parses YYYY-MM-DD local midnight, ISO strings, and rejects invalid dates", () => {
    const localMs = parseSinceCutoffMs("2026-12-07");
    const expectedLocal = new Date(2026, 11, 7, 0, 0, 0, 0).getTime();
    assert.equal(localMs, expectedLocal);

    const iso = "2026-12-07T03:15:00.000Z";
    assert.equal(parseSinceCutoffMs(iso), Date.parse(iso));

    assert.equal(parseSinceCutoffMs("2026-02-30"), null);
    assert.equal(parseSinceCutoffMs("abc"), null);
    assert.equal(parseSinceCutoffMs("   "), null);
  });

  it("filters arrival timestamps accurately across presets", () => {
    const nowMs = new Date(2026, 11, 7, 14, 0, 0, 0).getTime();
    const todayMorning = new Date(2026, 11, 7, 9, 0, 0, 0).getTime();
    const twoDaysAgo = new Date(2026, 11, 5, 10, 0, 0, 0).getTime();
    const sixDaysAgo = new Date(2026, 11, 1, 10, 0, 0, 0).getTime();
    const tenDaysAgo = new Date(2026, 10, 27, 10, 0, 0, 0).getTime();
    const batchCutoff = new Date(2026, 11, 7, 8, 30, 0, 0).getTime();

    assert.equal(matchesIntakeDateFilter(Number.NaN, "all"), true);
    assert.equal(matchesIntakeDateFilter(Number.NaN, "today", { nowMs }), false);

    assert.equal(
      matchesIntakeDateFilter(todayMorning, "latest", {
        latestBatchCutoffMs: batchCutoff,
      }),
      true
    );
    assert.equal(
      matchesIntakeDateFilter(twoDaysAgo, "latest", {
        latestBatchCutoffMs: batchCutoff,
      }),
      false
    );

    assert.equal(
      matchesIntakeDateFilter(todayMorning, "today", { nowMs }),
      true
    );
    assert.equal(
      matchesIntakeDateFilter(twoDaysAgo, "today", { nowMs }),
      false
    );

    assert.equal(matchesIntakeDateFilter(twoDaysAgo, "3d", { nowMs }), true);
    assert.equal(matchesIntakeDateFilter(sixDaysAgo, "3d", { nowMs }), false);

    assert.equal(matchesIntakeDateFilter(sixDaysAgo, "7d", { nowMs }), true);
    assert.equal(matchesIntakeDateFilter(tenDaysAgo, "7d", { nowMs }), false);

    assert.equal(
      matchesIntakeDateFilter(twoDaysAgo, "since", {
        customSinceDate: "2026-12-05",
      }),
      true
    );
    assert.equal(
      matchesIntakeDateFilter(sixDaysAgo, "since", {
        customSinceDate: "2026-12-05",
      }),
      false
    );
  });

  it("extracts arrival timestamp fallback order and formats clean labels", () => {
    const ms = getCandidateArrivalMs({
      applied_at: "",
      created_at: "2026-12-07T02:00:00.000Z",
      tanggal_melamar: "2026-12-01",
    });
    assert.equal(ms, Date.parse("2026-12-07T02:00:00.000Z"));

    const dateLabel = formatSinceDateLabel("2026-12-07");
    assert.ok(dateLabel.length > 0);
    assert.equal(/[—–]/.test(dateLabel), false);

    const isoLabel = formatSinceDateLabel("2026-12-07T03:15:00.000Z");
    assert.ok(isoLabel.length > 0);
    assert.equal(/[—–]/.test(isoLabel), false);

    const batchLabel = formatBatchTimestamp(Date.parse("2026-12-07T03:15:00.000Z"));
    assert.ok(batchLabel.length > 0);
    assert.equal(/[—–]/.test(batchLabel), false);
  });
});
