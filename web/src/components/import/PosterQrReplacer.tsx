"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ImageIcon,
  RotateCcw,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  clampNormalizedBox,
  DEFAULT_FALLBACK_QR_BOX,
  detectQrInPosterImage,
  type NormalizedQrBox,
  renderReplacedPosterToCanvas,
} from "@/lib/poster-qr";

const MAX_POSTER_BYTES = 15 * 1024 * 1024;

export function PosterQrReplacer({
  applyUrl,
  jobTitle,
  publicApplyCode,
  linkSource,
}: {
  applyUrl: string;
  jobTitle: string;
  publicApplyCode: string;
  linkSource: string;
}) {
  const { showToast } = useToast();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = React.useRef<HTMLImageElement | null>(null);
  const objectUrlRef = React.useRef<string | null>(null);

  const [posterName, setPosterName] = React.useState("");
  const [imageReady, setImageReady] = React.useState(false);
  const [detecting, setDetecting] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [qrDetected, setQrDetected] = React.useState(false);
  const [detectedData, setDetectedData] = React.useState<string | null>(null);
  const [initialBox, setInitialBox] = React.useState<NormalizedQrBox>(
    DEFAULT_FALLBACK_QR_BOX
  );
  const [box, setBox] = React.useState<NormalizedQrBox>(DEFAULT_FALLBACK_QR_BOX);

  React.useEffect(() => {
    return () => {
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

    void renderReplacedPosterToCanvas(img, box, applyUrl, canvas, 1400).catch(
      () => {
        if (!cancelled) {
          showToast("Gagal merender pratinjau poster.", "error");
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [imageReady, box, applyUrl, showToast]);

  function handleSelectPoster(file: File | null | undefined) {
    if (!file) return;
    if (file.size === 0) {
      showToast("File poster kosong.", "error");
      return;
    }
    if (file.size > MAX_POSTER_BYTES) {
      showToast("Ukuran gambar poster melebihi batas maksimal 15 MB.", "error");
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

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setPosterName(file.name);
    setDetecting(true);
    setImageReady(false);

    const img = new Image();
    img.onload = () => {
      loadedImageRef.current = img;
      const detected = detectQrInPosterImage(img);
      setQrDetected(detected.found);
      setDetectedData(detected.decodedData);
      setInitialBox(detected.box);
      setBox(detected.box);
      setImageReady(true);
      setDetecting(false);

      if (detected.found) {
        showToast(
          "QR lama di poster terdeteksi dan langsung diganti dengan QR lowongan ini.",
          "success"
        );
      } else {
        showToast(
          "QR lama tidak ditemukan otomatis. Klik area poster atau geser slider untuk menaruh QR.",
          "info"
        );
      }
    };
    img.onerror = () => {
      setDetecting(false);
      showToast("File gambar poster gagal dibaca.", "error");
    };
    img.src = url;
  }

  function handleCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const cx = (e.clientX - bounds.left) / bounds.width;
    const cy = (e.clientY - bounds.top) / bounds.height;
    setBox((prev) => clampNormalizedBox({ ...prev, cx, cy }));
  }

  async function handleDownloadPoster() {
    const img = loadedImageRef.current;
    if (!img || !applyUrl) return;
    setExporting(true);
    try {
      const exportCanvas = document.createElement("canvas");
      await renderReplacedPosterToCanvas(img, box, applyUrl, exportCanvas, 3200);
      const dataUrl = exportCanvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = dataUrl;
      const srcSuffix = linkSource !== "apply_link" ? `-${linkSource}` : "";
      a.download = `poster-qr-${publicApplyCode || "loker"}${srcSuffix}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast(`Poster ${jobTitle} dengan QR baru berhasil diunduh.`, "success");
    } catch {
      showToast("Gagal mengekspor poster PNG.", "error");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
            <ImageIcon className="h-3.5 w-3.5 text-zinc-700" strokeWidth={1.75} />
            <span>Ganti QR di Poster Loker Otomatis</span>
          </div>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Unggah desain poster lowongan (PNG, JPG, WebP) agar QR lama
            terdeteksi otomatis dan langsung diganti dengan QR Drop CV{" "}
            <strong className="text-zinc-800">{jobTitle}</strong>.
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
            <Upload className="h-3.5 w-3.5" />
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
          <ImageIcon
            className="h-6 w-6 mx-auto text-zinc-700 mb-2"
            strokeWidth={1.75}
          />
          <div className="text-xs font-semibold text-zinc-900">
            {detecting
              ? "Mendeteksi QR pada poster..."
              : "Tarik & lepas poster loker ke sini, atau klik untuk memilih gambar"}
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">
            Mendukung PNG, JPG, atau WebP hingga 15 MB. Proses berjalan langsung di
            browser.
          </div>
        </label>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 space-y-2">
            <div
              className={`rounded-lg border px-3 py-2 flex items-start gap-2 text-[11px] ${
                qrDetected
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              {qrDetected ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
              )}
              <div className="min-w-0">
                <div className="font-semibold">
                  {qrDetected
                    ? "QR lama terdeteksi otomatis dan langsung diganti."
                    : "QR lama tidak terdeteksi di poster."}
                </div>
                <div className="opacity-85 truncate">
                  {qrDetected && detectedData
                    ? `QR lama terbaca: ${detectedData}`
                    : "Klik langsung area pada gambar pratinjau untuk memindahkan QR."}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-3 flex flex-col items-center gap-2">
              <canvas
                ref={previewCanvasRef}
                onClick={handleCanvasClick}
                title="Klik di mana saja pada poster untuk memindahkan posisi QR"
                className="max-h-[440px] w-auto max-w-full rounded border border-zinc-100 cursor-crosshair"
              />
              <div className="text-[11px] text-zinc-500">
                File: <strong className="text-zinc-700">{posterName}</strong> · Klik
                gambar untuk memindahkan titik tengah QR
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-zinc-200 bg-white p-4 space-y-4">
            <div className="text-xs font-semibold text-zinc-900">
              Sesuaikan Posisi &amp; Ukuran QR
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
                  min={6}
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
            </div>

            <div className="pt-2 border-t border-zinc-200 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full justify-center"
                onClick={() => setBox(initialBox)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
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
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Poster (PNG)</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
