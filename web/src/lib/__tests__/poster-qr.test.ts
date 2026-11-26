import test from "node:test";
import assert from "node:assert/strict";
import {
  clampNormalizedBox,
  computeHdExportDimensions,
  computePosterQrDrawRect,
  createBoxFromEraseRect,
  createExpandedEraseRect,
  locationToNormalizedBox,
  normalizeAiQrBoundingBox,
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

test("computeHdExportDimensions upscales WhatsApp posters to HD and caps extremes", () => {
  const whatsappPoster = computeHdExportDimensions(720, 1280, {
    hdUpscale: true,
    minLongEdge: 2400,
    maxLongEdge: 3840,
    maxUpscaleFactor: 3,
  });
  assert.equal(whatsappPoster.width, 1350);
  assert.equal(whatsappPoster.height, 2400);
  assert.equal(whatsappPoster.upscaled, true);

  const tinyPoster = computeHdExportDimensions(400, 500, {
    hdUpscale: true,
    minLongEdge: 2400,
    maxLongEdge: 3840,
    maxUpscaleFactor: 3,
  });
  assert.equal(tinyPoster.width, 1200);
  assert.equal(tinyPoster.height, 1500);
  assert.equal(tinyPoster.scale, 3);
  assert.equal(tinyPoster.upscaled, true);

  const alreadyHd = computeHdExportDimensions(2400, 3200, {
    hdUpscale: true,
    minLongEdge: 2400,
    maxLongEdge: 3840,
  });
  assert.equal(alreadyHd.width, 2400);
  assert.equal(alreadyHd.height, 3200);
  assert.equal(alreadyHd.upscaled, false);

  const ultraHuge = computeHdExportDimensions(5000, 7000, {
    hdUpscale: true,
    minLongEdge: 2400,
    maxLongEdge: 3840,
  });
  assert.equal(ultraHuge.height, 3840);
  assert.equal(ultraHuge.upscaled, false);

  const noUpscale = computeHdExportDimensions(720, 1280, {
    hdUpscale: false,
    minLongEdge: 2400,
    maxLongEdge: 3840,
  });
  assert.equal(noUpscale.width, 720);
  assert.equal(noUpscale.height, 1280);
  assert.equal(noUpscale.upscaled, false);
});

test("normalizeAiQrBoundingBox converts Gemini 0..1000 coordinates and validates aspect", () => {
  const result = normalizeAiQrBoundingBox(
    {
      found: true,
      ymin: 820,
      xmin: 550,
      ymax: 900,
      xmax: 690,
      confidence: "high",
    },
    720,
    1280
  );

  assert.ok(result);
  assert.ok(Math.abs(result.box.cx - 0.62) < 0.001);
  assert.ok(Math.abs(result.box.cy - 0.86) < 0.001);
  assert.equal(result.box.rounded, false);
  assert.ok(result.eraseRect.x < 0.55);
  assert.ok(result.eraseRect.y < 0.82);
  assert.ok(result.eraseRect.x + result.eraseRect.width > 0.69);
  assert.ok(result.eraseRect.y + result.eraseRect.height > 0.9);

  const normalizedFloatResult = normalizeAiQrBoundingBox(
    {
      found: true,
      ymin: 0.78,
      xmin: 0.58,
      ymax: 0.88,
      xmax: 0.76,
    },
    720,
    1280
  );
  assert.ok(normalizedFloatResult);
  assert.ok(Math.abs(normalizedFloatResult.box.cx - 0.67) < 0.001);

  assert.equal(
    normalizeAiQrBoundingBox(
      { found: false, ymin: 0, xmin: 0, ymax: 0, xmax: 0 },
      720,
      1280
    ),
    null
  );
  assert.equal(
    normalizeAiQrBoundingBox(
      { found: true, ymin: 800, xmin: 500, ymax: 750, xmax: 600 },
      720,
      1280
    ),
    null
  );
  assert.equal(
    normalizeAiQrBoundingBox(
      { found: true, ymin: 100, xmin: 100, ymax: 150, xmax: 550 },
      720,
      1280
    ),
    null
  );
});

test("createExpandedEraseRect and createBoxFromEraseRect clamp and center cleanly", () => {
  const eraseRect = createExpandedEraseRect(0.9, 0.92, 0.98, 0.99, 0.15);
  assert.ok(eraseRect.x < 0.9);
  assert.ok(eraseRect.y < 0.92);
  assert.ok(eraseRect.x + eraseRect.width <= 1.0001);
  assert.ok(eraseRect.y + eraseRect.height <= 1.0001);

  const centeredBox = createBoxFromEraseRect(
    { x: 0.5, y: 0.8, width: 0.2, height: 0.1 },
    1000,
    2000
  );
  assert.ok(Math.abs(centeredBox.cx - 0.6) < 0.001);
  assert.ok(Math.abs(centeredBox.cy - 0.85) < 0.001);
  assert.ok(Math.abs(centeredBox.sizeRatio - 0.18) < 0.001);
});
