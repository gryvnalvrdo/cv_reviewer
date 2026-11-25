"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Loader2,
  Plug,
  Puzzle,
  RefreshCw,
  Unplug,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export interface ExtensionTokenSummary {
  id: string;
  label: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

type BridgeStatus = "checking" | "missing" | "disconnected" | "connected";

export function ExtensionConnectCard({
  onTokenCreated,
  showGuideLink = true,
  showSettingsLink = false,
  onOpenGuide,
}: {
  onTokenCreated?: (token: ExtensionTokenSummary) => void;
  showGuideLink?: boolean;
  showSettingsLink?: boolean;
  onOpenGuide?: () => void;
}) {
  const { showToast } = useToast();
  const [status, setStatus] = React.useState<BridgeStatus>("checking");
  const [extUserName, setExtUserName] = React.useState("");
  const [selectedJobTitle, setSelectedJobTitle] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const checkExtension = React.useCallback(() => {
    if (typeof window === "undefined") return;
    setStatus("checking");

    const hasMarker = document.documentElement.dataset.cvrExtension === "ready";
    let responded = false;

    const timeout = window.setTimeout(() => {
      if (!responded) {
        setStatus(hasMarker ? "disconnected" : "missing");
      }
    }, 650);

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
        setExtUserName(String(event.data.userName || ""));
        setSelectedJobTitle(String(event.data.selectedJobTitle || ""));
        setStatus(event.data.connected ? "connected" : "disconnected");
      }
    };

    window.addEventListener("message", onMessage);
    window.postMessage({ type: "CVR_BRIDGE_PING" }, window.location.origin);
  }, []);

  React.useEffect(() => {
    checkExtension();
  }, [checkExtension]);

  async function handleOneClickConnect() {
    setBusy(true);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Chrome HR" }),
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
      "Ekstensi belum terdeteksi di Chrome. Unduh file .zip, ekstrak, lalu muat di chrome://extensions.",
      "info"
    );
  }

  function handleDisconnect() {
    window.postMessage({ type: "CVR_BRIDGE_DISCONNECT" }, window.location.origin);
    setStatus("disconnected");
    setExtUserName("");
    setSelectedJobTitle("");
    showToast("Koneksi ekstensi Chrome diputuskan.", "info");
  }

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
            {showGuideLink &&
              (onOpenGuide ? (
                <Button variant="ghost" size="sm" onClick={onOpenGuide}>
                  <span>Panduan</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Link href="/import?tab=guide">
                  <Button variant="ghost" size="sm">
                    <span>Panduan</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              ))}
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
            {showGuideLink &&
              (onOpenGuide ? (
                <Button variant="ghost" size="sm" onClick={onOpenGuide}>
                  <span>Cara Pakai</span>
                </Button>
              ) : (
                <Link href="/import?tab=guide">
                  <Button variant="ghost" size="sm">
                    <span>Cara Pakai</span>
                  </Button>
                </Link>
              ))}
          </div>
        </div>
      )}

      {status === "missing" && (
        <div className="space-y-3">
          <p className="text-xs text-zinc-600 leading-relaxed">
            Pasang ekstensi Chrome <strong>CV Reviewer</strong> sekali saja di
            laptop HR: unduh file zip, ekstrak, lalu muat lewat{" "}
            <code className="font-mono-num">chrome://extensions</code>. Setelah
            aktif, langsung klik tombol hubungkan di bawah.
          </p>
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
            <a
              href="/downloads/cv-reviewer-extension.zip"
              download="cv-reviewer-extension.zip"
            >
              <Button variant="secondary" size="sm">
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Ekstensi (.zip)</span>
              </Button>
            </a>
            {showSettingsLink && (
              <Link href="/settings?tab=tokens">
                <Button variant="ghost" size="sm">
                  <span>Perangkat</span>
                </Button>
              </Link>
            )}
            {showGuideLink &&
              (onOpenGuide ? (
                <Button variant="ghost" size="sm" onClick={onOpenGuide}>
                  <span>Cara Pasang</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Link href="/import?tab=guide">
                  <Button variant="ghost" size="sm">
                    <span>Cara Pasang</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
