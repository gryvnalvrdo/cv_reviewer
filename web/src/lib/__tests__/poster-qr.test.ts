import test from "node:test";
import assert from "node:assert/strict";
import {
  clampNormalizedBox,
  computePosterQrDrawRect,
  locationToNormalizedBox,
} from "../poster-qr";

test("clampNormalizedBox bounds out-of-range coordinates safely", () => {
  const clamped = clampNormalizedBox({
    cx: 1.5,
    cy: -0.2,
    sizeRatio: 0.99,
    paddingRatio: 0.5,
    rounded: true,
  });

  assert.equal(clamped.cx, 0.96);
  assert.equal(clamped.cy, 0.04);
  assert.equal(clamped.sizeRatio, 0.65);
  assert.equal(clamped.paddingRatio, 0.25);
  assert.equal(clamped.rounded, true);
});

test("locationToNormalizedBox maps full-image downscaled QR corners back accurately", () => {
  const box = locationToNormalizedBox(
    {
      topLeftCorner: { x: 400, y: 800 },
      topRightCorner: { x: 500, y: 800 },
      bottomLeftCorner: { x: 400, y: 900 },
      bottomRightCorner: { x: 500, y: 900 },
    },
    0,
    0,
    0.5,
    1200,
    2000
  );

  assert.ok(Math.abs(box.cx - 0.75) < 0.001);
  assert.ok(Math.abs(box.cy - 0.85) < 0.001);
  assert.ok(Math.abs(box.sizeRatio - 200 / 1200) < 0.001);
  assert.equal(box.rounded, false);
});

test("locationToNormalizedBox maps quadrant-offset QR corners accurately", () => {
  const box = locationToNormalizedBox(
    {
      topLeftCorner: { x: 100, y: 150 },
      topRightCorner: { x: 300, y: 150 },
      bottomLeftCorner: { x: 100, y: 350 },
      bottomRightCorner: { x: 300, y: 350 },
    },
    900,
    1200,
    1,
    2000,
    2000
  );

  assert.ok(Math.abs(box.cx - 1100 / 2000) < 0.001);
  assert.ok(Math.abs(box.cy - 1450 / 2000) < 0.001);
  assert.ok(Math.abs(box.sizeRatio - 0.1) < 0.001);
});

test("computePosterQrDrawRect computes padded centered QR bounds within canvas", () => {
  const rect = computePosterQrDrawRect(
    {
      cx: 0.99,
      cy: 0.99,
      sizeRatio: 0.2,
      paddingRatio: 0.1,
      rounded: true,
    },
    1000,
    1500
  );

  assert.equal(rect.qrSize, 200);
  assert.equal(rect.bgSize, 240);
  assert.equal(rect.bgX, 760);
  assert.equal(rect.bgY, 1260);
  assert.equal(rect.qrX, rect.bgX + 20);
  assert.equal(rect.qrY, rect.bgY + 20);
  assert.ok(rect.borderRadius > 0);
});
