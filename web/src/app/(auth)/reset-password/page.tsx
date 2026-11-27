"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, KeyRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/Input";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [checkingSession, setCheckingSession] = React.useState(true);
  const [hasSession, setHasSession] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setHasSession(Boolean(data.user));
      setCheckingSession(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (password.length < 8) {
      setErrorMsg("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Konfirmasi kata sandi tidak sama.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setErrorMsg(error.message || "Gagal memperbarui kata sandi.");
        return;
      }
      setDone(true);
      setTimeout(() => {
        router.push("/jobs");
        router.refresh();
      }, 1200);
    } catch {
      setErrorMsg("Terjadi gangguan jaringan saat menyimpan kata sandi.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f5f6] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-[380px] bg-white border border-zinc-200 rounded-xl shadow-[0_8px_30px_rgba(0,0,0,0.04)] p-6 sm:p-7">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-9 w-9 rounded-lg bg-zinc-100 border border-zinc-200 flex items-center justify-center shrink-0">
            <KeyRound className="h-4 w-4 text-zinc-800" strokeWidth={1.75} />
          </div>
          <div>
            <h1 className="text-[16px] font-semibold text-zinc-950 tracking-[-0.015em] leading-tight">
              Atur Ulang Kata Sandi
            </h1>
            <p className="text-[11px] text-zinc-500 leading-tight mt-0.5">
              Portal Rekrutmen Internal HR
            </p>
          </div>
        </div>

        {checkingSession ? (
          <p className="text-xs text-zinc-500 py-4">Memeriksa tautan pemulihan...</p>
        ) : done ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>
                Kata sandi berhasil diperbarui. Mengarahkan Anda ke portal lowongan...
              </span>
            </div>
          </div>
        ) : !hasSession ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-md px-3 py-2.5 text-xs text-amber-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>
                Tautan pemulihan sudah tidak valid atau kedaluwarsa. Silakan minta tautan baru dari halaman masuk.
              </span>
            </div>
            <Link
              href="/login"
              className="inline-flex h-10 w-full items-center justify-center rounded-md bg-zinc-950 px-4 text-sm font-medium text-white hover:bg-zinc-800"
            >
              Kembali ke Halaman Masuk
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                Kata sandi baru
              </label>
              <PasswordInput
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                Ulangi kata sandi baru
              </label>
              <PasswordInput
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang kata sandi"
              />
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 rounded-md px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{errorMsg}</span>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              loading={loading}
              className="w-full h-10"
            >
              Simpan Kata Sandi Baru
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
