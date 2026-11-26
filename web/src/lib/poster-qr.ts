import jsQR from "jsqr";
import QRCode from "qrcode";

export interface QrCornerPoint {
  x: number;
  y: number;
}

export interface QrLocation {
  topLeftCorner: QrCornerPoint;
  topRightCorner: QrCornerPoint;
  bottomLeftCorner: QrCornerPoint;
  bottomRightCorner: QrCornerPoint;
}

export interface NormalizedQrBox {
  cx: number;
  cy: number;
  sizeRatio: number;
  paddingRatio: number;
  rounded: boolean;
}

export interface NormalizedEraseRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HdExportDimensions {
  width: number;
  height: number;
  scale: number;
  upscaled: boolean;
}

export interface AiQrBoundingBoxInput {
  found: boolean;
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
  confidence?: string;
}

export interface PosterQrDrawRect {
  bgX: number;
  bgY: number;
  bgSize: number;
  qrX: number;
  qrY: number;
  qrSize: number;
  borderRadius: number;
}

export type QrDetectionMethod =
  | "barcode_detector"
  | "full"
  | "quadrant"
  | "tile"
  | "ai_vision"
  | "fallback";

export interface QrDetectionResult {
  found: boolean;
  box: NormalizedQrBox;
  eraseRect: NormalizedEraseRect | null;
  decodedData: string | null;
  method: QrDetectionMethod;
}

export interface PosterRenderOptions {
  maxDim?: number;
  hdUpscale?: boolean;
  minLongEdge?: number;
  enhanceSharpness?: boolean;
  eraseRect?: NormalizedEraseRect | null;
}

interface DetectedBarcodeResult {
  rawValue?: string;
  boundingBox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  cornerPoints?: Array<{ x: number; y: number }>;
}

interface BrowserBarcodeDetectorInstance {
  detect(source: HTMLCanvasElement | HTMLImageElement): Promise<DetectedBarcodeResult[]>;
}

interface BrowserBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BrowserBarcodeDetectorInstance;
}

export const DEFAULT_FALLBACK_QR_BOX: NormalizedQrBox = {
  cx: 0.82,
  cy: 0.84,
  sizeRatio: 0.2,
  paddingRatio: 0.08,
  rounded: true,
};

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampNormalizedBox(box: NormalizedQrBox): NormalizedQrBox {
  return {
    cx: clampNumber(box.cx, 0.04, 0.96),
    cy: clampNumber(box.cy, 0.04, 0.96),
    sizeRatio: clampNumber(box.sizeRatio, 0.05, 0.65),
    paddingRatio: clampNumber(box.paddingRatio, 0, 0.25),
    rounded: Boolean(box.rounded),
  };
}

export function clampNormalizedEraseRect(rect: NormalizedEraseRect): NormalizedEraseRect {
  const x = clampNumber(rect.x, 0, 0.98);
  const y = clampNumber(rect.y, 0, 0.98);
  const width = clampNumber(rect.width, 0.02, 1 - x);
  const height = clampNumber(rect.height, 0.02, 1 - y);
  return { x, y, width, height };
}

export function createExpandedEraseRect(
  xMin: number,
  yMin: number,
  xMax: number,
  yMax: number,
  expandRatio = 0.12
): NormalizedEraseRect {
  const safeX1 = clampNumber(Math.min(xMin, xMax), 0, 1);
  const safeY1 = clampNumber(Math.min(yMin, yMax), 0, 1);
  const safeX2 = clampNumber(Math.max(xMin, xMax), 0, 1);
  const safeY2 = clampNumber(Math.max(yMin, yMax), 0, 1);
  const rawW = Math.max(0.02, safeX2 - safeX1);
  const rawH = Math.max(0.02, safeY2 - safeY1);
  const padX = rawW * expandRatio;
  const padY = rawH * expandRatio;
  const ex1 = clampNumber(safeX1 - padX, 0, 0.98);
  const ey1 = clampNumber(safeY1 - padY, 0, 0.98);
  const ex2 = clampNumber(safeX2 + padX, ex1 + 0.02, 1);
  const ey2 = clampNumber(safeY2 + padY, ey1 + 0.02, 1);
  return clampNormalizedEraseRect({
    x: ex1,
    y: ey1,
    width: ex2 - ex1,
    height: ey2 - ey1,
  });
}

export function createBoxFromEraseRect(
  eraseRect: NormalizedEraseRect,
  imgWidth: number,
  imgHeight: number
): NormalizedQrBox {
  const safeRect = clampNormalizedEraseRect(eraseRect);
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  const minSide = Math.min(safeW, safeH);
  const pixelSide = Math.min(safeRect.width * safeW, safeRect.height * safeH) * 0.9;
  return clampNormalizedBox({
    cx: safeRect.x + safeRect.width / 2,
    cy: safeRect.y + safeRect.height / 2,
    sizeRatio: pixelSide / minSide,
    paddingRatio: 0.06,
    rounded: false,
  });
}

export function normalizeAiQrBoundingBox(
  raw: AiQrBoundingBoxInput,
  imgWidth: number,
  imgHeight: number
): { box: NormalizedQrBox; eraseRect: NormalizedEraseRect } | null {
  if (!raw.found) return null;
  const coords = [raw.ymin, raw.xmin, raw.ymax, raw.xmax];
  if (coords.some((n) => !Number.isFinite(n))) return null;

  const divisor = Math.max(...coords) <= 1.05 ? 1 : 1000;
  const yMin = clampNumber(raw.ymin / divisor, 0, 1);
  const xMin = clampNumber(raw.xmin / divisor, 0, 1);
  const yMax = clampNumber(raw.ymax / divisor, 0, 1);
  const xMax = clampNumber(raw.xmax / divisor, 0, 1);

  const boxW = xMax - xMin;
  const boxH = yMax - yMin;
  if (xMax <= xMin || yMax <= yMin) return null;
  if (boxW < 0.025 || boxH < 0.025 || boxW > 0.7 || boxH > 0.7) return null;

  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  const pixelW = boxW * safeW;
  const pixelH = boxH * safeH;
  const aspect = pixelW / Math.max(1, pixelH);
  if (aspect < 0.55 || aspect > 1.85) return null;

  const eraseRect = createExpandedEraseRect(xMin, yMin, xMax, yMax, 0.12);
  const sidePx = Math.max(pixelW, pixelH);
  const sizeRatio = clampNumber(sidePx / Math.min(safeW, safeH), 0.05, 0.55);

  return {
    box: clampNormalizedBox({
      cx: (xMin + xMax) / 2,
      cy: (yMin + yMax) / 2,
      sizeRatio,
      paddingRatio: 0.06,
      rounded: false,
    }),
    eraseRect,
  };
}

export function computeHdExportDimensions(
  width: number,
  height: number,
  options?: {
    hdUpscale?: boolean;
    minLongEdge?: number;
    maxLongEdge?: number;
    maxUpscaleFactor?: number;
  }
): HdExportDimensions {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 32, height: 32, scale: 1, upscaled: false };
  }

  const hdUpscale = options?.hdUpscale ?? true;
  const minLongEdge = options?.minLongEdge ?? 2400;
  const maxLongEdge = options?.maxLongEdge ?? 3840;
  const maxUpscaleFactor = options?.maxUpscaleFactor ?? 3;

  const longEdge = Math.max(width, height);
  let scale = 1;
  if (hdUpscale && longEdge < minLongEdge) {
    scale = Math.min(maxUpscaleFactor, minLongEdge / longEdge);
  } else if (longEdge > maxLongEdge) {
    scale = maxLongEdge / longEdge;
  }

  return {
    width: Math.max(32, Math.round(width * scale)),
    height: Math.max(32, Math.round(height * scale)),
    scale,
    upscaled: scale > 1.02,
  };
}

export function locationToNormalizedBox(
  location: QrLocation,
  regionOffsetX: number,
  regionOffsetY: number,
  regionScale: number,
  imgWidth: number,
  imgHeight: number
): NormalizedQrBox {
  const safeScale = regionScale > 0 ? regionScale : 1;
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  const baseDim = Math.max(1, Math.min(safeW, safeH));

  const corners = [
    location.topLeftCorner,
    location.topRightCorner,
    location.bottomLeftCorner,
    location.bottomRightCorner,
  ];

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const pt of corners) {
    const origX = regionOffsetX + pt.x / safeScale;
    const origY = regionOffsetY + pt.y / safeScale;
    if (origX < minX) minX = origX;
    if (origX > maxX) maxX = origX;
    if (origY < minY) minY = origY;
    if (origY > maxY) maxY = origY;
  }

  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const side = Math.max(width, height);
  const cx = (minX + maxX) / 2 / safeW;
  const cy = (minY + maxY) / 2 / safeH;
  const sizeRatio = side / baseDim;

  return clampNormalizedBox({
    cx,
    cy,
    sizeRatio,
    paddingRatio: 0.08,
    rounded: false,
  });
}

export function computePosterQrDrawRect(
  box: NormalizedQrBox,
  imgWidth: number,
  imgHeight: number
): PosterQrDrawRect {
  const safeW = Math.max(32, Math.round(imgWidth));
  const safeH = Math.max(32, Math.round(imgHeight));
  const safeBox = clampNormalizedBox(box);
  const minSide = Math.min(safeW, safeH);

  const qrSize = Math.max(32, Math.round(safeBox.sizeRatio * minSide));
  const padPx = Math.round(qrSize * safeBox.paddingRatio);
  const bgSize = Math.min(minSide, qrSize + padPx * 2);
  const actualQrSize = Math.max(24, bgSize - padPx * 2);

  const centerX = Math.round(safeBox.cx * safeW);
  const centerY = Math.round(safeBox.cy * safeH);
  const bgX = Math.max(0, Math.min(safeW - bgSize, Math.round(centerX - bgSize / 2)));
  const bgY = Math.max(0, Math.min(safeH - bgSize, Math.round(centerY - bgSize / 2)));
  const qrX = bgX + Math.round((bgSize - actualQrSize) / 2);
  const qrY = bgY + Math.round((bgSize - actualQrSize) / 2);
  const borderRadius = safeBox.rounded ? Math.round(bgSize * 0.06) : 0;

  return {
    bgX,
    bgY,
    bgSize,
    qrX,
    qrY,
    qrSize: actualQrSize,
    borderRadius,
  };
}

function boundsToDetectionResult(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  imgWidth: number,
  imgHeight: number,
  decodedData: string | null,
  method: QrDetectionMethod
): QrDetectionResult {
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const side = Math.max(width, height);
  const box = clampNormalizedBox({
    cx: (minX + maxX) / 2 / safeW,
    cy: (minY + maxY) / 2 / safeH,
    sizeRatio: side / Math.min(safeW, safeH),
    paddingRatio: 0.08,
    rounded: false,
  });
  const eraseRect = createExpandedEraseRect(
    minX / safeW,
    minY / safeH,
    maxX / safeW,
    maxY / safeH,
    0.12
  );
  return {
    found: true,
    box,
    eraseRect,
    decodedData,
    method,
  };
}

function getBarcodeDetectorConstructor(): BrowserBarcodeDetectorConstructor | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as unknown as { BarcodeDetector?: BrowserBarcodeDetectorConstructor })
    .BarcodeDetector;
  return typeof candidate === "function" ? candidate : null;
}

function extractBarcodeRegionBounds(
  hit: DetectedBarcodeResult,
  offsetX: number,
  offsetY: number,
  scale: number
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const safeScale = scale > 0 ? scale : 1;
  if (hit.cornerPoints && hit.cornerPoints.length >= 4) {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const pt of hit.cornerPoints) {
      const x = offsetX + pt.x / safeScale;
      const y = offsetY + pt.y / safeScale;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (maxX > minX && maxY > minY) {
      return { minX, minY, maxX, maxY };
    }
  }
  if (hit.boundingBox && hit.boundingBox.width > 0 && hit.boundingBox.height > 0) {
    const minX = offsetX + hit.boundingBox.x / safeScale;
    const minY = offsetY + hit.boundingBox.y / safeScale;
    return {
      minX,
      minY,
      maxX: minX + hit.boundingBox.width / safeScale,
      maxY: minY + hit.boundingBox.height / safeScale,
    };
  }
  return null;
}

async function detectWithBarcodeDetector(
  img: HTMLImageElement
): Promise<QrDetectionResult | null> {
  const Detector = getBarcodeDetectorConstructor();
  if (!Detector) return null;

  let detector: BrowserBarcodeDetectorInstance;
  try {
    detector = new Detector({ formats: ["qr_code"] });
  } catch {
    return null;
  }

  const w = img.naturalWidth;
  const h = img.naturalHeight;

  try {
    const fullHits = await detector.detect(img);
    for (const hit of fullHits) {
      const bounds = extractBarcodeRegionBounds(hit, 0, 0, 1);
      if (bounds) {
        return boundsToDetectionResult(
          bounds.minX,
          bounds.minY,
          bounds.maxX,
          bounds.maxY,
          w,
          h,
          hit.rawValue || null,
          "barcode_detector"
        );
      }
    }
  } catch {
    return null;
  }

  const cropW = Math.round(w * 0.55);
  const cropH = Math.round(h * 0.55);
  const regions: Array<[number, number, number, number]> = [
    [w - cropW, h - cropH, cropW, cropH],
    [Math.round(w * 0.2), Math.round(h * 0.5), Math.round(w * 0.6), Math.round(h * 0.5)],
    [0, h - cropH, cropW, cropH],
    [w - cropW, 0, cropW, cropH],
    [0, 0, cropW, cropH],
  ];

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  for (const [sx, sy, sw, sh] of regions) {
    const scale = clampNumber(1400 / Math.max(1, sw, sh), 1, 2.5);
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    try {
      const hits = await detector.detect(canvas);
      for (const hit of hits) {
        const bounds = extractBarcodeRegionBounds(hit, sx, sy, scale);
        if (bounds) {
          return boundsToDetectionResult(
            bounds.minX,
            bounds.minY,
            bounds.maxX,
            bounds.maxY,
            w,
            h,
            hit.rawValue || null,
            "barcode_detector"
          );
        }
      }
    } catch {
      continue;
    }
  }

  return null;
}

type JsQrFilterMode = "raw" | "contrast" | "otsu";

function applyContrastStretch(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const stretched = clampNumber(Math.round((luma - 128) * 1.55 + 128), 0, 255);
    data[i] = stretched;
    data[i + 1] = stretched;
    data[i + 2] = stretched;
  }
}

function applyOtsuBinarization(data: Uint8ClampedArray): void {
  const hist = new Uint32Array(256);
  const pixelCount = data.length / 4;
  if (pixelCount <= 0) return;

  for (let i = 0; i < data.length; i += 4) {
    const luma = clampNumber(
      Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]),
      0,
      255
    );
    hist[luma] += 1;
  }

  let sum = 0;
  for (let t = 0; t < 256; t += 1) {
    sum += t * hist[t];
  }

  let sumB = 0;
  let wB = 0;
  let maxVariance = 0;
  let threshold = 128;

  for (let t = 0; t < 256; t += 1) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = pixelCount - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const meanB = sumB / wB;
    const meanF = (sum - sumB) / wF;
    const variance = wB * wF * (meanB - meanF) * (meanB - meanF);
    if (variance > maxVariance) {
      maxVariance = variance;
      threshold = t;
    }
  }

  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const val = luma >= threshold ? 255 : 0;
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
  }
}

function scanRegion(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  targetDim: number,
  filterMode: JsQrFilterMode,
  method: QrDetectionMethod
): QrDetectionResult | null {
  const safeSw = Math.max(1, Math.round(sw));
  const safeSh = Math.max(1, Math.round(sh));
  const scale = clampNumber(targetDim / Math.max(safeSw, safeSh), 0.25, 2.5);
  const canvasW = Math.max(1, Math.round(safeSw * scale));
  const canvasH = Math.max(1, Math.round(safeSh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, safeSw, safeSh, 0, 0, canvasW, canvasH);
  const imageData = ctx.getImageData(0, 0, canvasW, canvasH);

  if (filterMode === "contrast") {
    applyContrastStretch(imageData.data);
  } else if (filterMode === "otsu") {
    applyOtsuBinarization(imageData.data);
  }

  const found = jsQR(imageData.data, canvasW, canvasH, {
    inversionAttempts: "attemptBoth",
  });
  if (!found) return null;

  const corners = [
    found.location.topLeftCorner,
    found.location.topRightCorner,
    found.location.bottomLeftCorner,
    found.location.bottomRightCorner,
  ];
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const pt of corners) {
    const origX = sx + pt.x / scale;
    const origY = sy + pt.y / scale;
    if (origX < minX) minX = origX;
    if (origX > maxX) maxX = origX;
    if (origY < minY) minY = origY;
    if (origY > maxY) maxY = origY;
  }

  return boundsToDetectionResult(
    minX,
    minY,
    maxX,
    maxY,
    img.naturalWidth,
    img.naturalHeight,
    found.data || null,
    method
  );
}

export async function detectQrInPosterImage(
  img: HTMLImageElement
): Promise<QrDetectionResult> {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) {
    return {
      found: false,
      box: { ...DEFAULT_FALLBACK_QR_BOX },
      eraseRect: null,
      decodedData: null,
      method: "fallback",
    };
  }

  const nativeHit = await detectWithBarcodeDetector(img);
  if (nativeHit) return nativeHit;

  const full1400 = scanRegion(img, 0, 0, w, h, 1400, "raw", "full");
  if (full1400) return full1400;

  const full2200 = scanRegion(img, 0, 0, w, h, 2200, "raw", "full");
  if (full2200) return full2200;

  const cropW = Math.round(w * 0.55);
  const cropH = Math.round(h * 0.55);
  const quadrants: Array<[number, number, number, number]> = [
    [w - cropW, h - cropH, cropW, cropH],
    [0, h - cropH, cropW, cropH],
    [Math.round(w * 0.2), Math.round(h * 0.45), Math.round(w * 0.6), Math.round(h * 0.55)],
    [w - cropW, 0, cropW, cropH],
    [0, 0, cropW, cropH],
  ];

  for (const [sx, sy, sw, sh] of quadrants) {
    const hit = scanRegion(img, sx, sy, sw, sh, 1200, "raw", "quadrant");
    if (hit) return hit;
  }

  for (const [sx, sy, sw, sh] of quadrants.slice(0, 3)) {
    const hit = scanRegion(img, sx, sy, sw, sh, 1200, "contrast", "quadrant");
    if (hit) return hit;
  }

  const tileW = Math.round(w * 0.4);
  const tileH = Math.round(h * 0.36);
  const xStarts = [0, Math.round(w * 0.3), Math.max(0, w - tileW)];
  const yStarts = [Math.round(h * 0.4), Math.max(0, h - tileH)];
  const fineTiles: Array<[number, number, number, number]> = [];
  for (const sy of yStarts) {
    for (const sx of xStarts) {
      fineTiles.push([sx, sy, tileW, tileH]);
    }
  }

  for (const [sx, sy, sw, sh] of fineTiles) {
    const rawTile = scanRegion(img, sx, sy, sw, sh, 900, "raw", "tile");
    if (rawTile) return rawTile;
    const otsuTile = scanRegion(img, sx, sy, sw, sh, 900, "otsu", "tile");
    if (otsuTile) return otsuTile;
  }

  return {
    found: false,
    box: { ...DEFAULT_FALLBACK_QR_BOX },
    eraseRect: null,
    decodedData: null,
    method: "fallback",
  };
}

export async function preparePosterBlobForAiDetection(
  img: HTMLImageElement,
  maxDim = 1280
): Promise<Blob | null> {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return null;

  const scale = Math.min(1, maxDim / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(32, Math.round(w * scale));
  canvas.height = Math.max(32, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.88);
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function medianSorted(values: number[]): number {
  if (values.length === 0) return 255;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function sampleSurroundingBackgroundColor(
  ctx: CanvasRenderingContext2D,
  ex: number,
  ey: number,
  ew: number,
  eh: number,
  canvasW: number,
  canvasH: number
): string {
  const ring = Math.max(4, Math.round(Math.min(ew, eh) * 0.08));
  const x0 = Math.max(0, Math.floor(ex - ring));
  const y0 = Math.max(0, Math.floor(ey - ring));
  const x1 = Math.min(canvasW, Math.ceil(ex + ew + ring));
  const y1 = Math.min(canvasH, Math.ceil(ey + eh + ring));
  const sampleW = x1 - x0;
  const sampleH = y1 - y0;
  if (sampleW <= 0 || sampleH <= 0) return "#ffffff";

  let pixels: Uint8ClampedArray;
  try {
    pixels = ctx.getImageData(x0, y0, sampleW, sampleH).data;
  } catch {
    return "#ffffff";
  }

  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const innerLeft = Math.floor(ex) - x0;
  const innerRight = Math.ceil(ex + ew) - x0;
  const innerTop = Math.floor(ey) - y0;
  const innerBottom = Math.ceil(ey + eh) - y0;

  for (let py = 0; py < sampleH; py += 2) {
    for (let px = 0; px < sampleW; px += 2) {
      const insideErase =
        px >= innerLeft && px <= innerRight && py >= innerTop && py <= innerBottom;
      if (insideErase) continue;
      const idx = (py * sampleW + px) * 4;
      if (pixels[idx + 3] < 200) continue;
      rs.push(pixels[idx]);
      gs.push(pixels[idx + 1]);
      bs.push(pixels[idx + 2]);
    }
  }

  if (rs.length < 12) return "#ffffff";
  return `rgb(${medianSorted(rs)}, ${medianSorted(gs)}, ${medianSorted(bs)})`;
}

function applyGentleLuminanceSharpen(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  amount = 0.32
): void {
  if (width < 4 || height < 4) return;
  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(0, 0, width, height);
  } catch {
    return;
  }

  const src = new Uint8ClampedArray(imageData.data);
  const dst = imageData.data;
  const total = width * height;
  const luma = new Float32Array(total);

  for (let i = 0, p = 0; i < total; i += 1, p += 4) {
    luma[i] = 0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2];
  }

  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const idx = row + x;
      const blur =
        (luma[idx - width - 1] +
          luma[idx - width] +
          luma[idx - width + 1] +
          luma[idx - 1] +
          luma[idx] +
          luma[idx + 1] +
          luma[idx + width - 1] +
          luma[idx + width] +
          luma[idx + width + 1]) /
        9;
      const delta = luma[idx] - blur;
      if (Math.abs(delta) <= 4) continue;
      const boost = delta * amount;
      const p = idx * 4;
      dst[p] = clampNumber(Math.round(src[p] + boost), 0, 255);
      dst[p + 1] = clampNumber(Math.round(src[p + 1] + boost), 0, 255);
      dst[p + 2] = clampNumber(Math.round(src[p + 2] + boost), 0, 255);
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

function drawCrispQrCode(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  darkColor = "#18181b",
  lightColor = "#ffffff"
): void {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const moduleCount = qr.modules.size;
  const quietModules = 1;
  const totalModules = moduleCount + quietModules * 2;
  const cellSize = size / totalModules;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = lightColor;
  ctx.fillRect(x, y, size, size);

  ctx.fillStyle = darkColor;
  for (let row = 0; row < moduleCount; row += 1) {
    const y0 = Math.floor(y + (row + quietModules) * cellSize);
    const y1 = Math.ceil(y + (row + quietModules + 1) * cellSize);
    const modH = Math.max(1, y1 - y0);
    for (let col = 0; col < moduleCount; col += 1) {
      if (!qr.modules.get(row, col)) continue;
      const x0 = Math.floor(x + (col + quietModules) * cellSize);
      const x1 = Math.ceil(x + (col + quietModules + 1) * cellSize);
      ctx.fillRect(x0, y0, Math.max(1, x1 - x0), modH);
    }
  }
  ctx.restore();
}

export async function renderReplacedPosterToCanvas(
  img: HTMLImageElement,
  box: NormalizedQrBox,
  applyUrl: string,
  targetCanvas: HTMLCanvasElement,
  optionsOrMaxDim: number | PosterRenderOptions = 3200
): Promise<HdExportDimensions> {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) {
    return { width: 32, height: 32, scale: 1, upscaled: false };
  }

  const opts: PosterRenderOptions =
    typeof optionsOrMaxDim === "number"
      ? {
          maxDim: optionsOrMaxDim,
          hdUpscale: false,
          enhanceSharpness: false,
          eraseRect: null,
        }
      : optionsOrMaxDim;

  const dims = computeHdExportDimensions(w, h, {
    hdUpscale: opts.hdUpscale ?? false,
    minLongEdge: opts.minLongEdge ?? 2400,
    maxLongEdge: opts.maxDim ?? 3840,
    maxUpscaleFactor: 3,
  });

  targetCanvas.width = dims.width;
  targetCanvas.height = dims.height;
  const ctx = targetCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return dims;

  ctx.clearRect(0, 0, dims.width, dims.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, dims.width, dims.height);

  if (opts.enhanceSharpness && dims.upscaled) {
    applyGentleLuminanceSharpen(ctx, dims.width, dims.height, 0.32);
  }

  if (opts.eraseRect) {
    const safeErase = clampNormalizedEraseRect(opts.eraseRect);
    const ex = Math.floor(safeErase.x * dims.width);
    const ey = Math.floor(safeErase.y * dims.height);
    const ew = Math.min(dims.width - ex, Math.ceil(safeErase.width * dims.width));
    const eh = Math.min(dims.height - ey, Math.ceil(safeErase.height * dims.height));
    const bgColor = sampleSurroundingBackgroundColor(
      ctx,
      ex,
      ey,
      ew,
      eh,
      dims.width,
      dims.height
    );
    ctx.save();
    ctx.fillStyle = bgColor;
    ctx.fillRect(ex, ey, ew, eh);
    ctx.restore();
  }

  const rect = computePosterQrDrawRect(box, dims.width, dims.height);

  ctx.save();
  ctx.fillStyle = "#ffffff";
  if (rect.borderRadius > 0) {
    drawRoundedRectPath(
      ctx,
      rect.bgX,
      rect.bgY,
      rect.bgSize,
      rect.bgSize,
      rect.borderRadius
    );
    ctx.fill();
    ctx.strokeStyle = "#e4e4e7";
    ctx.lineWidth = Math.max(1, Math.round(rect.bgSize * 0.006));
    ctx.stroke();
  } else {
    ctx.fillRect(rect.bgX, rect.bgY, rect.bgSize, rect.bgSize);
  }
  ctx.restore();

  if (applyUrl) {
    drawCrispQrCode(ctx, applyUrl, rect.qrX, rect.qrY, rect.qrSize);
  }

  return dims;
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ["Lowongan Kerja"];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        for (let j = i + 1; j < words.length; j += 1) {
          current = `${current} ${words[j]}`;
        }
        break;
      }
    }
  }
  lines.push(current);

  const lastIdx = lines.length - 1;
  while (
    lines[lastIdx].length > 3 &&
    ctx.measureText(lines[lastIdx]).width > maxWidth
  ) {
    lines[lastIdx] = `${lines[lastIdx].slice(0, -4).trimEnd()}...`;
  }
  return lines.slice(0, maxLines);
}

export async function renderLabeledQrCardDataUrl(params: {
  applyUrl: string;
  jobTitle: string;
  sourceLabel?: string;
  companyName?: string;
}): Promise<string> {
  const width = 900;
  const height = 1140;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#e4e4e7";
  ctx.lineWidth = 4;
  drawRoundedRectPath(ctx, 20, 20, width - 40, height - 40, 32);
  ctx.stroke();

  const brandLabel = params.companyName
    ? `${params.companyName.toUpperCase()} · PORTAL KARIER`
    : "PORTAL DROP CV RESMI";
  ctx.font = "700 22px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  const pillW = Math.min(width - 120, ctx.measureText(brandLabel).width + 56);
  const pillX = (width - pillW) / 2;
  const pillY = 68;
  ctx.fillStyle = "#18181b";
  drawRoundedRectPath(ctx, pillX, pillY, pillW, 50, 25);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(brandLabel, width / 2, pillY + 26);

  const titleFontSize = params.jobTitle.length > 34 ? 36 : 44;
  ctx.font = `800 ${titleFontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillStyle = "#09090b";
  ctx.textBaseline = "top";
  const titleLines = wrapCanvasLines(ctx, params.jobTitle, width - 140, 2);
  let titleY = 154;
  for (const line of titleLines) {
    ctx.fillText(line, width / 2, titleY);
    titleY += titleFontSize + 10;
  }

  ctx.font = "500 24px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillStyle = "#71717a";
  const subtitle = params.sourceLabel
    ? `Drop CV · Sumber: ${params.sourceLabel}`
    : "Drop CV Resmi";
  ctx.fillText(subtitle, width / 2, titleY + 12);

  const frameSize = 560;
  const frameX = (width - frameSize) / 2;
  const frameY = 330;
  ctx.fillStyle = "#fafafa";
  ctx.strokeStyle = "#e4e4e7";
  ctx.lineWidth = 3;
  drawRoundedRectPath(ctx, frameX, frameY, frameSize, frameSize, 28);
  ctx.fill();
  ctx.stroke();

  const qrSize = 500;
  drawCrispQrCode(ctx, params.applyUrl, frameX + 30, frameY + 30, qrSize);

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.font = "700 30px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillStyle = "#18181b";
  ctx.fillText("Scan QR untuk Kirim CV (PDF / DOCX / Foto)", width / 2, 938);

  ctx.font = "500 22px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillStyle = "#71717a";
  ctx.fillText(
    "Tanpa isi formulir panjang · Langsung masuk tim HR",
    width / 2,
    992
  );

  return canvas.toDataURL("image/png");
}
