"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eraser,
  ImageIcon,
  Loader2,
  Move,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { UPLOAD_LIMITS } from "@/lib/app-config";
import {
  clampNormalizedBox,
  clampNormalizedEraseRect,
  computeHdExportDimensions,
  createBoxFromEraseRect,
  DEFAULT_FALLBACK_QR_BOX,
  detectQrInPosterImage,
  type NormalizedEraseRect,
  type NormalizedQrBox,
  preparePosterBlobForAiDetection,
  type QrDetectionMethod,
  renderReplacedPosterToCanvas,
} from "@/lib/poster-qr";

type DetectStage = "idle" | "local" | "ai";
type CanvasMode = "move" | "erase";

interface DragDraft {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export function PosterQrReplacer({
  applyUrl,
  jobTitle,
  publicApplyCode,
}: {
  applyUrl: string;
  jobTitle: string;
  publicApplyCode: string;
}) {
  const { showToast } = useToast();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = React.useRef<HTMLImageElement | null>(null);
  const objectUrlRef = React.useRef<string | null>(null);
  const detectionRunIdRef = React.useRef(0);

  const [posterName, setPosterName] = React.useState("");
  const [imageReady, setImageReady] = React.useState(false);
  const [detectStage, setDetectStage] = React.useState<DetectStage>("idle");
  const [exporting, setExporting] = React.useState(false);
  const [qrDetected, setQrDetected] = React.useState(false);
  const [detectionMethod, setDetectionMethod] =
    React.useState<QrDetectionMethod>("fallback");
  const [detectedData, setDetectedData] = React.useState<string | null>(null);
  const [sourceDimensions, setSourceDimensions] = React.useState<{
    width: number;
    height: number;
  } | null>(null);
  const [hdUpscale, setHdUpscale] = React.useState(true);
  const [canvasMode, setCanvasMode] = React.useState<CanvasMode>("move");
  const [dragDraft, setDragDraft] = React.useState<DragDraft | null>(null);

  const [initialBox, setInitialBox] = React.useState<NormalizedQrBox>(
    DEFAULT_FALLBACK_QR_BOX
  );
  const [box, setBox] = React.useState<NormalizedQrBox>(DEFAULT_FALLBACK_QR_BOX);
  const [initialEraseRect, setInitialEraseRect] =
    React.useState<NormalizedEraseRect | null>(null);
  const [eraseRect, setEraseRect] = React.useState<NormalizedEraseRect | null>(
    null
  );

  const detecting = detectStage !== "idle";

  const exportDimensions = React.useMemo(() => {
    if (!sourceDimensions) return null;
    return computeHdExportDimensions(
      sourceDimensions.width,
      sourceDimensions.height,
      {
        hdUpscale,
        minLongEdge: 2400,
        maxLongEdge: 3840,
        maxUpscaleFactor: 3,
      }
    );
  }, [sourceDimensions, hdUpscale]);

  React.useEffect(() => {
    return () => {
      detectionRunIdRef.current += 1;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  React.useEffect(() => {
    const img = loadedImageRef.current;
    const canvas = previewCanvasRef.current;
    if (!imageReady || !img || !canvas || !applyUrl) return;
    let cancelled = false;

    void renderReplacedPosterToCanvas(img, box, applyUrl, canvas, {
      maxDim: 1600,
      hdUpscale: false,
      enhanceSharpness: false,
      eraseRect,
    }).catch(() => {
      if (!cancelled) {
        showToast("Gagal merender pratinjau poster.", "error");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [imageReady, box, eraseRect, applyUrl, showToast]);

  function applyDetectionOutcome(params: {
    found: boolean;
    nextBox: NormalizedQrBox;
    nextEraseRect: NormalizedEraseRect | null;
    nextDecodedData: string | null;
    nextMethod: QrDetectionMethod;
  }) {
    setQrDetected(params.found);
    setDetectedData(params.nextDecodedData);
    setDetectionMethod(params.nextMethod);
    setInitialBox(params.nextBox);
    setBox(params.nextBox);
    setInitialEraseRect(params.nextEraseRect);
    setEraseRect(params.nextEraseRect);
    setCanvasMode(params.found ? "move" : "erase");
    setDragDraft(null);
    setImageReady(true);
    setDetectStage("idle");
  }

  function handleSelectPoster(file: File | null | undefined) {
    if (!file) return;
    if (file.size === 0) {
      showToast("File poster kosong.", "error");
      return;
    }
    if (file.size > UPLOAD_LIMITS.posterMaxBytes) {
      showToast(
        `Ukuran gambar poster melebihi batas maksimal ${UPLOAD_LIMITS.posterMaxMb} MB.`,
        "error"
      );
      return;
    }
    const lower = file.name.toLowerCase();
    const validType =
      file.type.startsWith("image/") ||
      lower.endsWith(".png") ||
      lower.endsWith(".jpg") ||
      lower.endsWith(".jpeg") ||
      lower.endsWith(".webp");
    if (!validType) {
      showToast("Gunakan file gambar PNG, JPG, atau WebP.", "error");
      return;
    }

    const runId = detectionRunIdRef.current + 1;
    detectionRunIdRef.current = runId;

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setPosterName(file.name);
    setDetectStage("local");
    setImageReady(false);
    setDragDraft(null);

    const img = new Image();
    img.onload = async () => {
      if (runId !== detectionRunIdRef.current) return;
      loadedImageRef.current = img;
      setSourceDimensions({
        width: img.naturalWidth,
        height: img.naturalHeight,
      });

      const localResult = await detectQrInPosterImage(img);
      if (runId !== detectionRunIdRef.current) return;

      if (localResult.found) {
        applyDetectionOutcome({
          found: true,
          nextBox: localResult.box,
          nextEraseRect: localResult.eraseRect,
          nextDecodedData: localResult.decodedData,
          nextMethod: localResult.method,
        });
        showToast(
          "QR lama terdeteksi otomatis, dihapus bersih, dan langsung diganti.",
          "success"
        );
        return;
      }

      setDetectStage("ai");
      let aiMatched = false;

      try {
        const blob = await preparePosterBlobForAiDetection(img, 1280);
        if (runId !== detectionRunIdRef.current) return;

        if (blob) {
          const body = new FormData();
          body.append(
            "file",
            new File([blob], "poster-preview.jpg", { type: "image/jpeg" })
          );
          body.append("width", String(img.naturalWidth));
          body.append("height", String(img.naturalHeight));

          const res = await fetch("/api/posters/detect-qr", {
            method: "POST",
            body,
          });
          if (runId !== detectionRunIdRef.current) return;

          if (res.ok) {
            const payload = (await res.json()) as {
              ok?: boolean;
              found?: boolean;
              box?: NormalizedQrBox | null;
              eraseRect?: NormalizedEraseRect | null;
            };
            if (
              payload.ok &&
              payload.found &&
              payload.box &&
              payload.eraseRect
            ) {
              aiMatched = true;
              applyDetectionOutcome({
                found: true,
                nextBox: clampNormalizedBox(payload.box),
                nextEraseRect: clampNormalizedEraseRect(payload.eraseRect),
                nextDecodedData: null,
                nextMethod: "ai_vision",
              });
              showToast(
                "QR lama terdeteksi otomatis, dihapus bersih, dan langsung diganti.",
                "success"
              );
            }
          }
        }
      } catch {
        aiMatched = false;
      }

      if (aiMatched || runId !== detectionRunIdRef.current) return;

      applyDetectionOutcome({
        found: false,
        nextBox: { ...DEFAULT_FALLBACK_QR_BOX },
        nextEraseRect: null,
        nextDecodedData: null,
        nextMethod: "fallback",
      });
      showToast(
        "QR lama belum terdeteksi otomatis. Tarik kotak di atas QR lama pada pratinjau untuk menghapus dan menggantinya.",
        "info"
      );
    };
    img.onerror = () => {
      if (runId !== detectionRunIdRef.current) return;
      setDetectStage("idle");
      showToast("File gambar poster gagal dibaca.", "error");
    };
    img.src = url;
  }

  function getNormalizedPointerCoords(
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } | null {
    const canvas = previewCanvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const x = Math.min(1, Math.max(0, (e.clientX - bounds.left) / bounds.width));
    const y = Math.min(1, Math.max(0, (e.clientY - bounds.top) / bounds.height));
    return { x, y };
  }

  function handleCanvasPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const coords = getNormalizedPointerCoords(e);
    if (!coords) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (canvasMode === "erase") {
      setDragDraft({
        startX: coords.x,
        startY: coords.y,
        currentX: coords.x,
        currentY: coords.y,
      });
      return;
    }

    setBox((prev) =>
      clampNormalizedBox({ ...prev, cx: coords.x, cy: coords.y })
    );
  }

  function handleCanvasPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const coords = getNormalizedPointerCoords(e);
    if (!coords) return;

    if (canvasMode === "erase") {
      setDragDraft((prev) =>
        prev ? { ...prev, currentX: coords.x, currentY: coords.y } : null
      );
      return;
    }

    setBox((prev) =>
      clampNormalizedBox({ ...prev, cx: coords.x, cy: coords.y })
    );
  }

  function finishEraseDrag(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (canvasMode !== "erase" || !dragDraft) return;

    const minX = Math.min(dragDraft.startX, dragDraft.currentX);
    const maxX = Math.max(dragDraft.startX, dragDraft.currentX);
    const minY = Math.min(dragDraft.startY, dragDraft.currentY);
    const maxY = Math.max(dragDraft.startY, dragDraft.currentY);
    const width = maxX - minX;
    const height = maxY - minY;
    setDragDraft(null);

    if (width < 0.025 || height < 0.025) {
      showToast(
        "Tarik kotak mengelilingi QR lama pada gambar untuk menghapusnya.",
        "info"
      );
      return;
    }

    const nextEraseRect = clampNormalizedEraseRect({
      x: minX,
      y: minY,
      width,
      height,
    });
    const imgW = sourceDimensions?.width || 1000;
    const imgH = sourceDimensions?.height || 1000;
    const snappedBox = createBoxFromEraseRect(nextEraseRect, imgW, imgH);

    setEraseRect(nextEraseRect);
    setBox(snappedBox);
    setQrDetected(true);
    setDetectionMethod("ai_vision");
    setCanvasMode("move");
    showToast("Area QR lama dihapus dan diganti dengan QR baru.", "success");
  }

  async function handleDownloadPoster() {
    const img = loadedImageRef.current;
    if (!img || !applyUrl) return;
    setExporting(true);
    try {
      const exportCanvas = document.createElement("canvas");
      const dims = await renderReplacedPosterToCanvas(
        img,
        box,
        applyUrl,
        exportCanvas,
        {
          maxDim: 3840,
          hdUpscale,
          minLongEdge: 2400,
          enhanceSharpness: hdUpscale,
          eraseRect,
        }
      );
      const dataUrl = exportCanvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `poster-qr-hd-${publicApplyCode || "loker"}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast(
        `Poster ${jobTitle} (${dims.width} × ${dims.height} px) berhasil diunduh.`,
        "success"
      );
    } catch {
      showToast("Gagal mengekspor poster PNG.", "error");
    } finally {
      setExporting(false);
    }
  }

  const dragPreviewStyle = React.useMemo(() => {
    if (!dragDraft) return null;
    const left = Math.min(dragDraft.startX, dragDraft.currentX) * 100;
    const top = Math.min(dragDraft.startY, dragDraft.currentY) * 100;
    const width = Math.abs(dragDraft.currentX - dragDraft.startX) * 100;
    const height = Math.abs(dragDraft.currentY - dragDraft.startY) * 100;
    return {
      left: `${left}%`,
      top: `${top}%`,
      width: `${width}%`,
      height: `${height}%`,
    };
  }, [dragDraft]);

  return (
    <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
            <ImageIcon
              className="h-3.5 w-3.5 text-zinc-700"
              strokeWidth={1.75}
            />
            <span>Ganti QR di Poster Loker Otomatis</span>
          </div>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Unggah desain poster lowongan (PNG, JPG, WebP) agar QR lama terhapus
            otomatis, langsung diganti QR Drop CV{" "}
            <strong className="text-zinc-800">{jobTitle}</strong>, dan diekspor
            tajam dalam kualitas HD.
          </p>
        </div>

        {imageReady && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="self-start sm:self-auto shrink-0"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Ganti Poster</span>
          </Button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          handleSelectPoster(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {!imageReady ? (
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleSelectPoster(e.dataTransfer.files?.[0]);
          }}
          className="block rounded-xl border-2 border-dashed border-zinc-300 bg-white hover:border-zinc-500 hover:bg-zinc-50 transition p-6 text-center cursor-pointer"
          onClick={() => fileInputRef.current?.click()}
        >
          {detecting ? (
            <Loader2
              className="h-6 w-6 mx-auto text-zinc-800 mb-2 animate-spin"
              strokeWidth={1.75}
            />
          ) : (
            <ImageIcon
              className="h-6 w-6 mx-auto text-zinc-700 mb-2"
              strokeWidth={1.75}
            />
          )}
          <div className="text-xs font-semibold text-zinc-900">
            {detectStage === "ai"
              ? "Memindai lebih teliti untuk mencari QR lama di poster..."
              : detectStage === "local"
                ? "Mendeteksi posisi QR lama di poster..."
                : "Tarik & lepas poster loker ke sini, atau klik untuk memilih gambar"}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">
            Mendukung PNG, JPG, atau WebP hingga {UPLOAD_LIMITS.posterMaxMb} MB. Poster kecil dari
            WhatsApp otomatis ditingkatkan ke resolusi HD.
          </div>
        </label>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 space-y-2.5">
            <div
              className={`rounded-lg border px-3 py-2 flex items-start gap-2 text-[11px] ${
                qrDetected
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              {qrDetected ? (
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600"
                  strokeWidth={1.75}
                />
              ) : (
                <AlertCircle
                  className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600"
                  strokeWidth={1.75}
                />
              )}
              <div className="min-w-0">
                <div className="font-semibold">
                  {qrDetected
                    ? "QR lama terdeteksi, dihapus bersih, dan langsung diganti."
                    : "QR lama belum terdeteksi otomatis."}
                </div>
                <div className="opacity-85 truncate">
                  {qrDetected && detectedData
                    ? `QR lama terbaca: ${detectedData}`
                    : qrDetected && detectionMethod === "ai_vision"
                      ? "Posisi QR lama ditandai otomatis menyesuaikan warna latar poster."
                      : "Tarik kotak di atas QR lama pada pratinjau untuk menghapus dan menimpa posisinya."}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setCanvasMode("move");
                    setDragDraft(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition ${
                    canvasMode === "move"
                      ? "bg-zinc-900 text-white"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  <Move className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Pindah Posisi QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCanvasMode("erase");
                    setDragDraft(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition ${
                    canvasMode === "erase"
                      ? "bg-zinc-900 text-white"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  <Eraser className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Tandai &amp; Hapus QR Lama</span>
                </button>
              </div>

              {eraseRect && (
                <button
                  type="button"
                  onClick={() => setEraseRect(null)}
                  title="Batalkan penutup QR lama"
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 transition"
                >
                  <span>Area QR lama ditutup</span>
                  <X className="h-3 w-3 text-zinc-500" strokeWidth={1.75} />
                </button>
              )}
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-3 flex flex-col items-center gap-2">
              <div className="relative inline-block select-none touch-none max-w-full">
                <canvas
                  ref={previewCanvasRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={finishEraseDrag}
                  onPointerCancel={finishEraseDrag}
                  title={
                    canvasMode === "erase"
                      ? "Tarik kotak di atas QR lama untuk menghapus dan menggantinya"
                      : "Klik atau geser pada poster untuk memindahkan posisi QR"
                  }
                  className="max-h-[460px] w-auto max-w-full rounded border border-zinc-100 cursor-crosshair block"
                />
                {dragPreviewStyle && (
                  <div
                    style={dragPreviewStyle}
                    className="pointer-events-none absolute border-2 border-dashed border-zinc-900 bg-zinc-900/15 rounded-sm"
                  />
                )}
              </div>
              <div className="text-[11px] text-zinc-500 text-center">
                File: <strong className="text-zinc-700">{posterName}</strong> ·{" "}
                {canvasMode === "erase"
                  ? "Tarik kotak tepat di atas QR lama untuk menutup dan menggantinya"
                  : "Klik atau geser gambar untuk memindahkan titik tengah QR baru"}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-zinc-200 bg-white p-4 space-y-4">
            <div className="text-xs font-semibold text-zinc-900">
              Sesuaikan Posisi &amp; Kualitas
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-600 font-medium">Ukuran QR</span>
                  <span className="font-mono-num text-zinc-900 font-semibold">
                    {Math.round(box.sizeRatio * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={55}
                  value={Math.round(box.sizeRatio * 100)}
                  onChange={(e) =>
                    setBox((prev) =>
                      clampNormalizedBox({
                        ...prev,
                        sizeRatio: Number(e.target.value) / 100,
                      })
                    )
                  }
                  className="w-full accent-zinc-900 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-600 font-medium">
                    Margin Putih Penutup
                  </span>
                  <span className="font-mono-num text-zinc-900 font-semibold">
                    {Math.round(box.paddingRatio * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={22}
                  value={Math.round(box.paddingRatio * 100)}
                  onChange={(e) =>
                    setBox((prev) =>
                      clampNormalizedBox({
                        ...prev,
                        paddingRatio: Number(e.target.value) / 100,
                      })
                    )
                  }
                  className="w-full accent-zinc-900 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-600 font-medium">
                    Posisi Horizontal (X)
                  </span>
                  <span className="font-mono-num text-zinc-900 font-semibold">
                    {Math.round(box.cx * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={96}
                  value={Math.round(box.cx * 100)}
                  onChange={(e) =>
                    setBox((prev) =>
                      clampNormalizedBox({
                        ...prev,
                        cx: Number(e.target.value) / 100,
                      })
                    )
                  }
                  className="w-full accent-zinc-900 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-600 font-medium">
                    Posisi Vertikal (Y)
                  </span>
                  <span className="font-mono-num text-zinc-900 font-semibold">
                    {Math.round(box.cy * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={96}
                  value={Math.round(box.cy * 100)}
                  onChange={(e) =>
                    setBox((prev) =>
                      clampNormalizedBox({
                        ...prev,
                        cy: Number(e.target.value) / 100,
                      })
                    )
                  }
                  className="w-full accent-zinc-900 cursor-pointer"
                />
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={box.rounded}
                  onChange={(e) =>
                    setBox((prev) => ({ ...prev, rounded: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-zinc-300 accent-zinc-900"
                />
                <span className="text-xs text-zinc-700">
                  Kotak putih dengan sudut membulat
                </span>
              </label>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-2.5 space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hdUpscale}
                    onChange={(e) => setHdUpscale(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-300 accent-zinc-900"
                  />
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-800">
                    <Sparkles className="h-3.5 w-3.5 text-zinc-700" strokeWidth={1.75} />
                    <span>Tingkatkan ke Resolusi HD</span>
                  </span>
                </label>

                {sourceDimensions && exportDimensions && (
                  <div className="text-[11px] text-zinc-500 font-mono-num pl-6">
                    {exportDimensions.upscaled
                      ? `Asli ${sourceDimensions.width} × ${sourceDimensions.height} px · Hasil HD ${exportDimensions.width} × ${exportDimensions.height} px`
                      : `Resolusi unduhan ${exportDimensions.width} × ${exportDimensions.height} px`}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-zinc-200 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full justify-center"
                onClick={() => {
                  setBox(initialBox);
                  setEraseRect(initialEraseRect);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Reset Posisi</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="w-full justify-center"
                loading={exporting}
                onClick={() => void handleDownloadPoster()}
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>
                  {hdUpscale ? "Unduh Poster HD (PNG)" : "Unduh Poster (PNG)"}
                </span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
