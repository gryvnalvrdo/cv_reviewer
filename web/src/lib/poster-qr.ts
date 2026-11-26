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

export interface PosterQrDrawRect {
  bgX: number;
  bgY: number;
  bgSize: number;
  qrX: number;
  qrY: number;
  qrSize: number;
  borderRadius: number;
}

export interface QrDetectionResult {
  found: boolean;
  box: NormalizedQrBox;
  decodedData: string | null;
  method: "full" | "quadrant" | "fallback";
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
    sizeRatio: clampNumber(box.sizeRatio, 0.06, 0.65),
    paddingRatio: clampNumber(box.paddingRatio, 0, 0.25),
    rounded: Boolean(box.rounded),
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

function scanRegion(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  maxDim: number,
  boostContrast: boolean
): { box: NormalizedQrBox; decodedData: string } | null {
  const safeSw = Math.max(1, Math.round(sw));
  const safeSh = Math.max(1, Math.round(sh));
  const scale = Math.min(1, maxDim / Math.max(safeSw, safeSh));
  const canvasW = Math.max(1, Math.round(safeSw * scale));
  const canvasH = Math.max(1, Math.round(safeSh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, sx, sy, safeSw, safeSh, 0, 0, canvasW, canvasH);
  const imageData = ctx.getImageData(0, 0, canvasW, canvasH);

  if (boostContrast) {
    const d = imageData.data;
    for (let i = 0; i < d.length; i += 4) {
      const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const stretched = clampNumber(Math.round((luma - 128) * 1.45 + 128), 0, 255);
      d[i] = stretched;
      d[i + 1] = stretched;
      d[i + 2] = stretched;
    }
  }

  const found = jsQR(imageData.data, canvasW, canvasH, {
    inversionAttempts: "attemptBoth",
  });
  if (!found) return null;

  return {
    box: locationToNormalizedBox(
      found.location,
      sx,
      sy,
      scale,
      img.naturalWidth,
      img.naturalHeight
    ),
    decodedData: found.data || "",
  };
}

export function detectQrInPosterImage(img: HTMLImageElement): QrDetectionResult {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) {
    return {
      found: false,
      box: { ...DEFAULT_FALLBACK_QR_BOX },
      decodedData: null,
      method: "fallback",
    };
  }

  const full1200 = scanRegion(img, 0, 0, w, h, 1200, false);
  if (full1200) {
    return {
      found: true,
      box: full1200.box,
      decodedData: full1200.decodedData,
      method: "full",
    };
  }

  const full2000 = scanRegion(img, 0, 0, w, h, 2000, false);
  if (full2000) {
    return {
      found: true,
      box: full2000.box,
      decodedData: full2000.decodedData,
      method: "full",
    };
  }

  const cropW = Math.round(w * 0.55);
  const cropH = Math.round(h * 0.55);
  const regions: Array<[number, number, number, number]> = [
    [w - cropW, h - cropH, cropW, cropH],
    [0, h - cropH, cropW, cropH],
    [w - cropW, 0, cropW, cropH],
    [0, 0, cropW, cropH],
    [Math.round(w * 0.2), Math.round(h * 0.45), Math.round(w * 0.6), Math.round(h * 0.55)],
  ];

  for (const [sx, sy, sw, sh] of regions) {
    const hit = scanRegion(img, sx, sy, sw, sh, 1100, false);
    if (hit) {
      return {
        found: true,
        box: hit.box,
        decodedData: hit.decodedData,
        method: "quadrant",
      };
    }
  }

  for (const [sx, sy, sw, sh] of regions.slice(0, 2)) {
    const hit = scanRegion(img, sx, sy, sw, sh, 1100, true);
    if (hit) {
      return {
        found: true,
        box: hit.box,
        decodedData: hit.decodedData,
        method: "quadrant",
      };
    }
  }

  return {
    found: false,
    box: { ...DEFAULT_FALLBACK_QR_BOX },
    decodedData: null,
    method: "fallback",
  };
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

export async function renderReplacedPosterToCanvas(
  img: HTMLImageElement,
  box: NormalizedQrBox,
  applyUrl: string,
  targetCanvas: HTMLCanvasElement,
  maxExportDim = 3200
): Promise<void> {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return;

  const scale = Math.min(1, maxExportDim / Math.max(w, h));
  const outW = Math.max(32, Math.round(w * scale));
  const outH = Math.max(32, Math.round(h * scale));

  targetCanvas.width = outW;
  targetCanvas.height = outH;
  const ctx = targetCanvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, outW, outH);
  ctx.drawImage(img, 0, 0, outW, outH);

  const rect = computePosterQrDrawRect(box, outW, outH);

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

  if (!applyUrl) return;
  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, applyUrl, {
    width: rect.qrSize,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#18181b", light: "#ffffff" },
  });
  ctx.drawImage(qrCanvas, rect.qrX, rect.qrY, rect.qrSize, rect.qrSize);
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
  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, params.applyUrl, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#18181b", light: "#ffffff" },
  });
  ctx.drawImage(qrCanvas, frameX + 30, frameY + 30, qrSize, qrSize);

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
