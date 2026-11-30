"use client";

import * as React from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  Loader2,
  Monitor,
  Plug,
  Puzzle,
  RefreshCw,
  Unplug,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";

export interface ExtensionTokenSummary {
  id: string;
  label: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

type BridgeStatus = "checking" | "missing" | "disconnected" | "connected";

function detectDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Chrome HR";
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : "Chrome";
  const os = /Windows/i.test(ua)
    ? "Windows"
    : /Macintosh|Mac OS/i.test(ua)
      ? "macOS"
      : /Linux/i.test(ua)
        ? "Linux"
        : "Desktop";
  return `${browser} · ${os}`;
}

export function ExtensionConnectCard({
  onTokenCreated,
  showGuideLink = true,
  showSettingsLink = false,
}: {
  onTokenCreated?: (token: ExtensionTokenSummary) => void;
  showGuideLink?: boolean;
  showSettingsLink?: boolean;
}) {
  const { showToast } = useToast();
  const [status, setStatus] = React.useState<BridgeStatus>("checking");
  const [extUserName, setExtUserName] = React.useState("");
  const [selectedJobTitle, setSelectedJobTitle] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [guideOpen, setGuideOpen] = React.useState(false);
  const [copiedExtUrl, setCopiedExtUrl] = React.useState(false);
  const [isMobileDevice, setIsMobileDevice] = React.useState(false);

  const storeUrl = (
    process.env.NEXT_PUBLIC_CHROME_EXTENSION_STORE_URL || ""
  ).trim();

  const checkExtension = React.useCallback((silent = false) => {
    if (typeof window === "undefined") return;
    if (!silent) {
      setStatus("checking");
    }

    const hasMarker = document.documentElement.dataset.cvrExtension === "ready";
    let responded = false;

    const onMessage = (event: MessageEvent) => {
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        !event.data ||
        typeof event.data !== "object"
      ) {
        return;
      }
      if (event.data.type === "CVR_BRIDGE_PONG") {
        responded = true;
        window.clearTimeout(timeout);
        window.removeEventListener("message", onMessage);
        const reportedBase = String(event.data.baseUrl || "").replace(/\/+$/, "");
        const sameOrigin = !reportedBase || reportedBase === window.location.origin;
        setExtUserName(String(event.data.userName || ""));
        setSelectedJobTitle(String(event.data.selectedJobTitle || ""));
        setStatus(event.data.connected && sameOrigin ? "connected" : "disconnected");
      }
    };

    const timeout = window.setTimeout(() => {
      window.removeEventListener("message", onMessage);
      if (!responded) {
        setStatus(hasMarker ? "disconnected" : "missing");
      }
    }, 650);

    window.addEventListener("message", onMessage);
    window.postMessage({ type: "CVR_BRIDGE_PING" }, window.location.origin);
  }, []);

  React.useEffect(() => {
    const mobile =
      typeof navigator !== "undefined" &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    if (mobile) {
      setIsMobileDevice(true);
      return;
    }
    checkExtension();

    const onReady = (event: MessageEvent) => {
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        !event.data ||
        event.data.type !== "CVR_BRIDGE_READY"
      ) {
        return;
      }
      checkExtension(true);
    };

    window.addEventListener("message", onReady);
    return () => {
      window.removeEventListener("message", onReady);
    };
  }, [checkExtension]);

  React.useEffect(() => {
    if (isMobileDevice || status !== "missing") return;
    const onFocus = () => {
      checkExtension(true);
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
    };
  }, [isMobileDevice, status, checkExtension]);

  async function handleOneClickConnect() {
    setBusy(true);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: detectDeviceLabel() }),
      });
      const data = await res.json();
      if (!res.ok || !data.plaintextToken) {
        showToast(data.error || "Gagal menyiapkan koneksi ekstensi.", "error");
        setBusy(false);
        return;
      }

      if (data.token && onTokenCreated) {
        onTokenCreated(data.token as ExtensionTokenSummary);
      }

      const donePromise = new Promise<{
        ok: boolean;
        error?: string;
        userName?: string;
      }>((resolve) => {
        const timer = window.setTimeout(() => {
          window.removeEventListener("message", onConnMsg);
          resolve({
            ok: false,
            error: "Ekstensi Chrome tidak merespons. Coba muat ulang halaman.",
          });
        }, 4000);

        const onConnMsg = (event: MessageEvent) => {
          if (
            event.source !== window ||
            event.origin !== window.location.origin ||
            !event.data ||
            event.data.type !== "CVR_BRIDGE_CONNECTED"
          ) {
            return;
          }
          window.clearTimeout(timer);
          window.removeEventListener("message", onConnMsg);
          resolve({
            ok: Boolean(event.data.ok),
            error: event.data.error,
            userName: event.data.userName,
          });
        };

        window.addEventListener("message", onConnMsg);
        window.postMessage(
          {
            type: "CVR_BRIDGE_CONNECT",
            apiToken: data.plaintextToken,
          },
          window.location.origin
        );
      });

      const bridgeRes = await donePromise;
      if (!bridgeRes.ok) {
        showToast(
          bridgeRes.error || "Gagal menghubungkan ke ekstensi Chrome.",
          "error"
        );
      } else {
        setStatus("connected");
        if (bridgeRes.userName) setExtUserName(bridgeRes.userName);
        showToast(
          "Ekstensi Chrome terhubung. Anda siap menarik pelamar dari Glints & JobStreet.",
          "success"
        );
        checkExtension();
      }
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleConnectWhenMissing() {
    if (typeof window === "undefined") return;
    setBusy(true);

    const detected = await new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => {
        window.removeEventListener("message", onPong);
        resolve(false);
      }, 500);

      const onPong = (event: MessageEvent) => {
        if (
          event.source !== window ||
          event.origin !== window.location.origin ||
          !event.data ||
          event.data.type !== "CVR_BRIDGE_PONG"
        ) {
          return;
        }
        window.clearTimeout(timer);
        window.removeEventListener("message", onPong);
        resolve(true);
      };

      window.addEventListener("message", onPong);
      window.postMessage({ type: "CVR_BRIDGE_PING" }, window.location.origin);
    });

    if (detected) {
      await handleOneClickConnect();
      return;
    }

    setBusy(false);
    showToast(
      "Ekstensi belum terdeteksi di tab ini. Pastikan memakai versi terbaru (v2.4.0) di chrome://extensions, muat ulang halaman ini (F5), lalu klik Hubungkan lagi.",
      "info"
    );
  }

  async function copyChromeExtensionsUrl() {
    try {
      await navigator.clipboard.writeText("chrome://extensions");
      setCopiedExtUrl(true);
      showToast(
        "Disalin. Tempel (Ctrl+V) di kolom alamat atas Chrome lalu tekan Enter.",
        "success"
      );
      window.setTimeout(() => setCopiedExtUrl(false), 2500);
    } catch {
      showToast("Ketik chrome://extensions di kolom alamat Chrome.", "info");
    }
  }

  function handleDisconnect() {
    window.postMessage({ type: "CVR_BRIDGE_DISCONNECT" }, window.location.origin);
    setStatus("disconnected");
    setExtUserName("");
    setSelectedJobTitle("");
    showToast("Koneksi ekstensi Chrome diputuskan.", "info");
  }

  const guideToggle = showGuideLink ? (
    <Button
      variant="ghost"
      size="sm"
      aria-expanded={guideOpen}
      onClick={() => setGuideOpen((v) => !v)}
    >
      <HelpCircle className="h-3.5 w-3.5" />
      <span>
        {status === "missing" ? "Cara Pasang (2 Menit)" : "Cara Pasang & Pakai"}
      </span>
      <ChevronDown
        className={cn(
          "h-3.5 w-3.5 transition-transform duration-150",
          guideOpen && "rotate-180"
        )}
      />
    </Button>
  ) : null;

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Puzzle className="h-4 w-4 text-zinc-700 shrink-0" />
          <h2 className="text-sm font-semibold text-zinc-900">
            Tarik Otomatis dari Glints &amp; JobStreet
          </h2>
        </div>
        {status === "connected" && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 shrink-0">
            <CheckCircle2 className="h-3 w-3" />
            <span>Terhubung</span>
          </span>
        )}
      </div>

      {isMobileDevice ? (
        <div className="space-y-3">
          <p className="text-xs text-zinc-600 leading-relaxed">
            Ekstensi Chrome hanya berjalan di browser laptop atau PC (Chrome atau
            Edge). Dari HP, Anda tetap bisa menambahkan pelamar lewat tab Upload
            PDF / DOCX atau membagikan Link &amp; QR Drop CV.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsMobileDevice(false);
                checkExtension();
              }}
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>Lihat opsi untuk laptop/PC</span>
            </Button>
            {guideToggle}
          </div>
        </div>
      ) : (
        <>
          {status === "checking" && (
            <div className="flex items-center gap-2 text-xs text-zinc-500 py-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Memeriksa ekstensi Chrome di browser Anda...</span>
            </div>
          )}

          {status === "connected" && (
            <div className="space-y-3">
              <p className="text-xs text-zinc-600 leading-relaxed">
                Chrome Extension sudah tersambung
                {extUserName ? ` sebagai ${extUserName}` : ""}.
                {selectedJobTitle
                  ? ` Target lowongan aktif saat ini: ${selectedJobTitle}.`
                  : " Buka halaman pelamar Glints/JobStreet untuk langsung mengirim data ke web."}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleOneClickConnect}
                  loading={busy}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Hubungkan Ulang</span>
                </Button>
                <Button
                  variant="destructive-outline"
                  size="sm"
                  onClick={handleDisconnect}
                >
                  <Unplug className="h-3.5 w-3.5" />
                  <span>Putuskan</span>
                </Button>
                {guideToggle}
              </div>
            </div>
          )}

          {status === "disconnected" && (
            <div className="space-y-3">
              <p className="text-xs text-zinc-600 leading-relaxed">
                Ekstensi Chrome sudah terpasang di browser ini. Klik satu tombol di
                bawah agar Glints &amp; JobStreet langsung tersambung tanpa mengisi
                kunci atau mengetik ulang kata sandi.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy}
                  onClick={handleOneClickConnect}
                >
                  <Plug className="h-3.5 w-3.5" />
                  <span>Hubungkan Ekstensi Chrome (1 Klik)</span>
                </Button>
                {guideToggle}
              </div>
            </div>
          )}

          {status === "missing" && (
            <div className="space-y-3">
              {storeUrl ? (
                <p className="text-xs text-zinc-600 leading-relaxed">
                  Pasang ekstensi Chrome <strong>CV Reviewer</strong> sekali saja di
                  laptop HR lewat Chrome Web Store, lalu klik hubungkan.
                </p>
              ) : (
                <p className="text-xs text-zinc-600 leading-relaxed">
                  Belum terpasang di laptop ini. Unduh 1 file{" "}
                  <code className="font-mono-num">.zip</code>, ekstrak menjadi 1
                  folder, lalu muat lewat{" "}
                  <code className="font-mono-num">chrome://extensions</code>. Cukup
                  sekali per laptop HR.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy}
                  onClick={handleConnectWhenMissing}
                >
                  <Plug className="h-3.5 w-3.5" />
                  <span>Hubungkan Ekstensi Chrome (1 Klik)</span>
                </Button>
                {storeUrl ? (
                  <a href={storeUrl} target="_blank" rel="noopener noreferrer">
                    <Button variant="secondary" size="sm">
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Pasang di Chrome (1 Klik)</span>
                    </Button>
                  </a>
                ) : (
                  <a
                    href="/downloads/cv-reviewer-extension.zip?v=2.4.0"
                    download="cv-reviewer-extension.zip"
                  >
                    <Button variant="secondary" size="sm">
                      <Download className="h-3.5 w-3.5" />
                      <span>Unduh Ekstensi (.zip)</span>
                    </Button>
                  </a>
                )}
                {showSettingsLink && (
                  <Link href="/settings?tab=tokens">
                    <Button variant="ghost" size="sm">
                      <span>Perangkat</span>
                    </Button>
                  </Link>
                )}
                {guideToggle}
              </div>
            </div>
          )}
        </>
      )}

      {showGuideLink && guideOpen && (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 space-y-3 text-xs text-zinc-700 leading-relaxed">
          <div className="font-semibold text-zinc-900">
            {storeUrl
              ? "Panduan Pasang via Chrome Web Store (1 Klik)"
              : "Panduan Pasang Pertama Kali (Cukup 1x per Laptop HR · ±2 Menit)"}
          </div>

          {storeUrl ? (
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                Klik tombol <strong>Pasang di Chrome (1 Klik)</strong> lalu klik{" "}
                <strong>Add to Chrome</strong>.
              </li>
              <li>
                Kembali ke halaman ini lalu klik{" "}
                <strong>Hubungkan Ekstensi Chrome (1 Klik)</strong>.
              </li>
              <li>
                Buka daftar pelamar di <strong>Glints</strong> atau{" "}
                <strong>JobStreet Employer</strong>, klik ikon puzzle di pojok
                kanan atas Chrome, pilih <strong>CV Reviewer Clipper</strong>,
                lalu klik <strong>Mulai Ambil &amp; Kirim ke Web</strong>.
              </li>
            </ol>
          ) : (
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                <strong>Unduh &amp; Ekstrak:</strong> Klik{" "}
                <strong>Unduh Ekstensi (.zip)</strong> (hanya 1 file kecil .zip). Buka
                folder <strong>Downloads</strong>, klik kanan file{" "}
                <code className="font-mono-num">cv-reviewer-extension.zip</code>
                , lalu pilih <strong>Extract All</strong> (atau{" "}
                <strong>Extract Here</strong>).
              </li>
              <li className="space-y-1.5">
                <div>
                  <strong>Buka Halaman Ekstensi Chrome:</strong> Buka tab baru
                  di Google Chrome, lalu tempel alamat berikut di kolom alamat
                  paling atas dan tekan <strong>Enter</strong>:
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1">
                  <code className="font-mono-num text-[11px] text-zinc-900">
                    chrome://extensions
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyChromeExtensionsUrl()}
                    className="inline-flex items-center gap-1 rounded bg-zinc-100 hover:bg-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-800 cursor-pointer"
                  >
                    {copiedExtUrl ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedExtUrl ? "Tersalin" : "Salin"}</span>
                  </button>
                </div>
              </li>
              <li>
                <strong>Aktifkan &amp; Pilih Folder:</strong> Di pojok kanan
                atas halaman Chrome tersebut, geser tombol{" "}
                <strong>Developer mode</strong> hingga menyala biru. Setelah itu
                klik tombol <strong>Load unpacked</strong> di pojok kiri atas,
                lalu <strong>pilih foldernya</strong> (
                <strong className="font-mono-num">cv-reviewer-extension</strong>
                ), bukan file{" "}
                <code className="font-mono-num">manifest.json</code>. Jika hasil
                Extract All membentuk folder ganda{" "}
                <code className="font-mono-num">cv-reviewer-extension</code> di
                dalam{" "}
                <code className="font-mono-num">cv-reviewer-extension</code>,
                klik folder bagian dalam lalu tekan{" "}
                <strong>Select Folder</strong>.
              </li>
              <li>
                <strong>Hubungkan &amp; Mulai Tarik Pelamar:</strong> Kembali ke
                tab web ini, muat ulang halaman sekali (tekan{" "}
                <code className="font-mono-num">F5</code> bila tab sudah dibuka
                sebelum memasang ekstensi), lalu klik{" "}
                <strong>Hubungkan Ekstensi Chrome (1 Klik)</strong>. Setelah
                status berubah menjadi <strong>Terhubung</strong>, buka daftar
                pelamar di <strong>Glints</strong> atau{" "}
                <strong>JobStreet Employer</strong>, klik ikon puzzle di pojok
                kanan atas Chrome, pilih <strong>CV Reviewer Clipper</strong>,
                lalu klik <strong>Mulai Ambil &amp; Kirim ke Web</strong>.
              </li>
            </ol>
          )}

          <div className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-[11px] text-zinc-600">
            <strong>Tips:</strong> Pemasangan hanya dilakukan 1 kali per laptop.
            Berikutnya Anda cukup klik ikon ekstensi di Chrome setiap kali ingin
            menarik pelamar baru.
          </div>

          {!storeUrl && status !== "missing" && (
            <div className="pt-1">
              <a
                href="/downloads/cv-reviewer-extension.zip?v=2.4.0"
                download="cv-reviewer-extension.zip"
              >
                <Button variant="secondary" size="sm">
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh Ekstensi (.zip)</span>
                </Button>
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
