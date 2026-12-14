"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput } from "@/components/ui/Input";
import { APP_BRAND } from "@/lib/app-config";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [forgotMode, setForgotMode] = React.useState(false);
  const [recoverySentMsg, setRecoverySentMsg] = React.useState<string | null>(
    null
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const [nextPath, setNextPath] = React.useState("/jobs");

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("error") === "link_expired") {
      setErrorMsg(
        "Tautan atur ulang kata sandi sudah kedaluwarsa atau tidak valid. Silakan minta tautan baru."
      );
    }
    const rawNext = (params.get("next") || "").trim();
    if (
      rawNext.startsWith("/") &&
      !rawNext.startsWith("//") &&
      !rawNext.startsWith("/login") &&
      !rawNext.startsWith("/reset-password")
    ) {
      setNextPath(rawNext);
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setRecoverySentMsg(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setErrorMsg(
          error.message === "Invalid login credentials"
            ? "Email atau kata sandi salah. Silakan periksa kembali."
            : error.message
        );
        return;
      }
      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMsg("Terjadi kesalahan koneksi ke layanan login.");
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setRecoverySentMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.error || "Gagal mengirim permintaan atur ulang sandi.");
        return;
      }
      setRecoverySentMsg(
        json.message ||
          "Jika email terdaftar dan aktif, tautan atur ulang sandi telah dikirim."
      );
    } catch {
      setErrorMsg("Terjadi gangguan jaringan saat mengirim tautan.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
      <div className="w-full max-w-[400px] rounded-2xl border border-zinc-200 bg-white p-7 space-y-6 shadow-2xs">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2.5">
            <img
              src={APP_BRAND.logoUrl}
              alt={APP_BRAND.name}
              className="h-8 w-8 object-contain shrink-0"
            />
            <span className="text-sm font-semibold text-zinc-900">
              {APP_BRAND.name}
            </span>
          </div>

          <div>
            <h1 className="text-xl font-bold text-zinc-900 tracking-tight">
              {forgotMode ? "Lupa Kata Sandi" : "Masuk ke Portal HR"}
            </h1>
            <p className="text-xs text-zinc-500 mt-1">
              {forgotMode
                ? "Masukkan email kantor Anda untuk menerima tautan atur ulang kata sandi."
                : "Gunakan akun internal perusahaan yang dikelola oleh Super Admin IT atau HR Admin."}
            </p>
          </div>
        </div>

        {errorMsg ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {errorMsg}
          </div>
        ) : null}

        {recoverySentMsg ? (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            <span>{recoverySentMsg}</span>
          </div>
        ) : null}

        {forgotMode ? (
          <form onSubmit={handleForgotSubmit} className="space-y-3.5">
            <div className="space-y-1">
              <label
                htmlFor="forgot-email"
                className="text-xs font-medium text-zinc-700 flex items-center gap-1.5"
              >
                <Mail className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                <span>Email Kantor</span>
              </label>
              <Input
                id="forgot-email"
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@perusahaan.com"
              />
            </div>

            <Button
              type="submit"
              size="lg"
              loading={loading}
              className="w-full"
            >
              Kirim Tautan Atur Ulang
            </Button>

            <button
              type="button"
              onClick={() => {
                setForgotMode(false);
                setErrorMsg(null);
                setRecoverySentMsg(null);
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 py-2 text-xs font-medium text-zinc-600 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/25 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Kembali ke halaman masuk</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1">
              <label
                htmlFor="login-email"
                className="text-xs font-medium text-zinc-700 flex items-center gap-1.5"
              >
                <Mail className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                <span>Email Kantor</span>
              </label>
              <Input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@perusahaan.com"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="login-password"
                  className="text-xs font-medium text-zinc-700 flex items-center gap-1.5"
                >
                  <Lock className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                  <span>Kata Sandi</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(true);
                    setErrorMsg(null);
                    setRecoverySentMsg(null);
                  }}
                  className="text-[11px] font-medium text-zinc-600 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/25 rounded px-1 py-0.5 cursor-pointer"
                >
                  Lupa kata sandi?
                </button>
              </div>
              <PasswordInput
                id="login-password"
                name="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan kata sandi"
              />
            </div>

            <Button
              type="submit"
              size="lg"
              loading={loading}
              className="w-full"
            >
              Masuk
            </Button>
          </form>
        )}

        <p className="text-[11px] text-zinc-500 leading-relaxed">
          Portal ini bersifat privat. Jika mengalami kendala akun, hubungi tim IT
          (Super Admin) atau HR Admin.
        </p>
      </div>
    </div>
  );
}
