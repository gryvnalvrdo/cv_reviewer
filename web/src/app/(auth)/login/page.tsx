"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput } from "@/components/ui/Input";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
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
      router.push("/jobs");
      router.refresh();
    } catch {
      setErrorMsg("Terjadi kesalahan koneksi ke layanan login.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
      <div className="w-full max-w-[400px] rounded-2xl border border-zinc-200 bg-white p-7 space-y-6 shadow-2xs">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-zinc-900 text-white font-bold text-xs flex items-center justify-center">
              CV
            </div>
            <span className="text-sm font-semibold text-zinc-900">
              CV Reviewer
            </span>
          </div>

          <div>
            <h1 className="text-xl font-bold text-zinc-900 tracking-tight">
              Masuk ke Portal HR
            </h1>
            <p className="text-xs text-zinc-500 mt-1">
              Gunakan akun internal perusahaan yang dibuat oleh HR Admin.
            </p>
          </div>
        </div>

        {errorMsg ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {errorMsg}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700 flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-zinc-400" />
              <span>Email Kantor</span>
            </label>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@perusahaan.com"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700 flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-zinc-400" />
              <span>Kata Sandi</span>
            </label>
            <PasswordInput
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

        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Portal ini bersifat privat. Pembuatan akun baru dikelola oleh HR Admin
          di menu Pengaturan.
        </p>
      </div>
    </div>
  );
}
