"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  FileUp,
  MapPin,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import type { ScreeningQuestion } from "@/lib/types";

const MAX_PUBLIC_CV_BYTES = 4 * 1024 * 1024;

function formatFileSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export function PublicApplyForm({
  slug,
  jobTitle,
  department,
  location,
  description,
  questions,
  sourceParam,
  quickCvOnly = false,
}: {
  slug: string;
  jobTitle: string;
  department: string;
  location: string;
  description: string;
  questions: ScreeningQuestion[];
  sourceParam: string;
  quickCvOnly?: boolean;
}) {
  const [nama, setNama] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [usia, setUsia] = React.useState("");
  const [gender, setGender] = React.useState("");
  const [lokasi, setLokasi] = React.useState("");
  const [gajiRaw, setGajiRaw] = React.useState("");
  const [pendidikan, setPendidikan] = React.useState("");
  const [expYears, setExpYears] = React.useState("");
  const [pengalamanKerja, setPengalamanKerja] = React.useState("");
  const [skillKriteria, setSkillKriteria] = React.useState("");
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const [cvFile, setCvFile] = React.useState<File | null>(null);
  const [honeypot, setHoneypot] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [submitted, setSubmitted] = React.useState(false);
  const [referenceCode, setReferenceCode] = React.useState<string | null>(null);
  const [submittedLabel, setSubmittedLabel] = React.useState("");
  const [submittedAt, setSubmittedAt] = React.useState("");
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const cvBytesRef = React.useRef<ArrayBuffer | null>(null);
  const storageKey = `cvr_applied_${slug}`;

  React.useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        referenceCode?: string;
        submittedLabel?: string;
        submittedAt?: string;
      };
      if (saved?.referenceCode) {
        setReferenceCode(saved.referenceCode);
        setSubmittedLabel(saved.submittedLabel || "");
        setSubmittedAt(saved.submittedAt || "");
        setSubmitted(true);
      }
    } catch {
    }
  }, [storageKey]);

  React.useEffect(() => {
    if (!submitting) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [submitting]);

  async function fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      window.clearTimeout(timer);
    }
  }

  function detectMagicKind(bytes: ArrayBuffer): "pdf" | "docx" | null {
    const view = new Uint8Array(bytes.slice(0, 5));
    if (
      view.length >= 5 &&
      view[0] === 0x25 &&
      view[1] === 0x50 &&
      view[2] === 0x44 &&
      view[3] === 0x46 &&
      view[4] === 0x2d
    ) {
      return "pdf";
    }
    if (
      view.length >= 4 &&
      view[0] === 0x50 &&
      view[1] === 0x4b &&
      view[2] === 0x03 &&
      view[3] === 0x04
    ) {
      return "docx";
    }
    return null;
  }

  function arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }

  async function handlePickCvFile(picked: File | null) {
    if (!picked) return;
    if (picked.size === 0) {
      cvBytesRef.current = null;
      setCvFile(null);
      setErrorMsg("File CV kosong. Silakan pilih file lain.");
      return;
    }
    if (picked.size > MAX_PUBLIC_CV_BYTES) {
      cvBytesRef.current = null;
      setCvFile(null);
      setErrorMsg(
        `Ukuran file "${picked.name}" (${formatFileSizeMb(picked.size)}) sudah melebihi batas maksimal 4 MB. Silakan kompres file CV atau pilih file yang lebih kecil.`
      );
      return;
    }

    let bytes: ArrayBuffer;
    try {
      bytes = await picked.arrayBuffer();
    } catch {
      cvBytesRef.current = null;
      setCvFile(null);
      setErrorMsg(
        "File tidak dapat dibaca dari perangkat. Simpan file CV ke penyimpanan lokal lalu pilih ulang."
      );
      return;
    }

    const magicKind = detectMagicKind(bytes);
    const lowerName = picked.name.toLowerCase();
    const isPdfMime = picked.type === "application/pdf";
    const isDocxMime =
      picked.type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const isPdf = magicKind === "pdf" || lowerName.endsWith(".pdf") || isPdfMime;
    const isDocx =
      magicKind === "docx" || lowerName.endsWith(".docx") || isDocxMime;

    if (!magicKind || (!isPdf && !isDocx)) {
      cvBytesRef.current = null;
      setCvFile(null);
      setErrorMsg("Hanya file PDF atau DOCX yang valid yang diperbolehkan.");
      return;
    }

    const normalizedName =
      lowerName.endsWith(".pdf") || lowerName.endsWith(".docx")
        ? picked.name
        : `${picked.name || "cv"}.${magicKind}`;
    const resolvedType =
      magicKind === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    cvBytesRef.current = bytes;
    const stableFile = new File([bytes], normalizedName, { type: resolvedType });
    setCvFile(stableFile);
    setErrorMsg(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (quickCvOnly && !cvFile) {
      setErrorMsg("Silakan pilih atau tarik file CV Anda terlebih dahulu.");
      return;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setErrorMsg(
        "Perangkat sedang tidak terhubung ke internet. Periksa koneksi Anda lalu coba lagi."
      );
      return;
    }

    setSubmitting(true);

    try {
      const form = new FormData();
      form.append("mode", quickCvOnly ? "cv" : "full");
      form.append("source", sourceParam || "apply_link");
      form.append("company_website", honeypot);

      if (quickCvOnly && cvFile) {
        form.append("cv_file", cvFile);
      } else {
        const infoText = questions
          .map((q) => `${q.label}\n${(answers[q.id] || "-").trim()}`)
          .join("\n\n");

        form.append("nama", nama.trim());
        form.append("email", email.trim());
        form.append("phone", phone.trim());
        form.append("usia", usia || "0");
        form.append("gender", gender);
        form.append("lokasi", lokasi.trim());
        form.append("gaji_raw", gajiRaw.trim());
        form.append("pendidikan", pendidikan.trim());
        form.append("pengalaman_tahun", expYears || "0");
        form.append("pengalaman_kerja", pengalamanKerja.trim());
        form.append("skill_kriteria", skillKriteria.trim());
        form.append("informasi_tambahan", infoText);
        if (cvFile) form.append("cv_file", cvFile);
      }

      let res: Response;
      try {
        res = await fetchWithTimeout(
          `/api/public/apply/${slug}`,
          {
            method: "POST",
            body: form,
          },
          25_000
        );
      } catch (networkErr) {
        if (quickCvOnly && cvFile && cvFile.size <= 3 * 1024 * 1024) {
          const bytes = cvBytesRef.current ?? (await cvFile.arrayBuffer());
          res = await fetchWithTimeout(
            `/api/public/apply/${slug}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                mode: "cv",
                source: sourceParam || "apply_link",
                company_website: honeypot,
                fileName: cvFile.name,
                fileType: cvFile.type,
                fileBase64: arrayBufferToBase64(bytes),
              }),
            },
            25_000
          );
        } else {
          throw networkErr;
        }
      }

      const rawText = await res.text();
      let data: { ok?: boolean; error?: string; referenceCode?: string } | null =
        null;
      try {
        data = rawText
          ? (JSON.parse(rawText) as {
              ok?: boolean;
              error?: string;
              referenceCode?: string;
            })
          : null;
      } catch {
        data = null;
      }
      if (!res.ok) {
        setErrorMsg(
          data?.error ||
            (res.status === 413
              ? "Ukuran file CV sudah melebihi batas maksimal 4 MB. Silakan kompres file CV atau pilih file yang lebih kecil."
              : res.status === 429 || res.status === 403
                ? "Terlalu banyak percobaan pengiriman dari jaringan ini. Silakan tunggu beberapa menit lalu coba lagi."
                : res.status === 504
                  ? "Waktu pemrosesan CV habis. Silakan coba kirim ulang."
                  : `Gagal mengirim lamaran (HTTP ${res.status}). Silakan coba lagi.`)
        );
        return;
      }
      const receivedDate = new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
      const label = quickCvOnly ? cvFile?.name || "CV Terunggah" : nama.trim();
      const refCode = data?.referenceCode || null;
      setReferenceCode(refCode);
      setSubmittedLabel(label);
      setSubmittedAt(receivedDate);
      setSubmitted(true);
      try {
        window.sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            referenceCode: refCode,
            submittedLabel: label,
            submittedAt: receivedDate,
          })
        );
      } catch {
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setErrorMsg(
          "Waktu unggah habis karena koneksi lambat. Pastikan sinyal internet stabil lalu coba kirim ulang."
        );
        return;
      }
      const detail = err instanceof Error && err.message ? ` (${err.message})` : "";
      setErrorMsg(
        `Koneksi gagal atau terputus saat mengunggah CV${detail}. Pastikan internet stabil lalu coba lagi.`
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetForAnother() {
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
    }
    cvBytesRef.current = null;
    setCvFile(null);
    setReferenceCode(null);
    setSubmittedLabel("");
    setSubmittedAt("");
    setErrorMsg(null);
    setSubmitted(false);
  }

  if (submitted) {
    const receivedDate =
      submittedAt ||
      new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-zinc-200 bg-white p-6 text-center space-y-4 shadow-xs">
          <div className="mx-auto h-12 w-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-zinc-900">
            Lamaran Anda Berhasil Dikirim!
          </h1>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Terima kasih telah melamar untuk posisi <strong>{jobTitle}</strong>.
            Tim HR kami akan meninjau profil Anda dan menghubungi melalui
            WhatsApp atau Email apabila sesuai kualifikasi.
          </p>
          <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-3 text-left text-xs space-y-1.5">
            {referenceCode ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500">Kode Referensi</span>
                <span className="font-mono-num font-semibold text-zinc-900 text-right">
                  {referenceCode}
                </span>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">Posisi</span>
              <span className="font-semibold text-zinc-900 text-right">
                {jobTitle}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">
                {quickCvOnly ? "Dokumen CV" : "Nama Pelamar"}
              </span>
              <span className="font-semibold text-zinc-900 text-right truncate max-w-[240px]">
                {submittedLabel ||
                  (quickCvOnly ? cvFile?.name || "CV Terunggah" : nama)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">Status</span>
              <span className="font-medium text-emerald-700 text-right">
                Lamaran diterima · {receivedDate}
              </span>
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleResetForAnother}
            className="min-h-[36px]"
          >
            Kirim lamaran lain
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 py-8 px-4">
      <div className="max-w-xl mx-auto space-y-5">
        <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-2 shadow-xs">
          <div className="inline-flex items-center rounded-md bg-zinc-100 border border-zinc-200 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-800">
            {quickCvOnly ? "Lamar Cepat" : "Form Lamaran Resmi"}
          </div>
          <h1 className="text-xl font-bold text-zinc-900">{jobTitle}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            {department ? <span>Divisi {department}</span> : null}
            {location ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {location}
              </span>
            ) : null}
          </div>
          {description ? (
            <p className="text-xs text-zinc-600 pt-2 leading-relaxed whitespace-pre-line">
              {description}
            </p>
          ) : null}
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4 shadow-xs"
        >
          {errorMsg ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
            >
              <AlertCircle
                className="h-4 w-4 shrink-0 mt-0.5"
                strokeWidth={1.75}
              />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="hidden"
            aria-hidden="true"
          />

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => {
              const picked = e.target.files?.[0] || null;
              void handlePickCvFile(picked);
              e.target.value = "";
            }}
            className="hidden"
          />

          {quickCvOnly ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-zinc-900">
                  Kirim CV Anda
                </div>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Cukup unggah file CV Anda (PDF atau DOCX, maks. 4 MB). Tidak
                  perlu mengisi formulir panjang.
                </p>
              </div>

              {cvFile ? (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-lg bg-white border border-zinc-200 flex items-center justify-center shrink-0">
                      <FileText className="h-4 w-4 text-zinc-700" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 truncate">
                        {cvFile.name}
                      </div>
                      <div className="font-mono-num text-[11px] text-zinc-500">
                        {(cvFile.size / 1024).toFixed(0)} KB
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Ganti file CV"
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Ganti file</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = e.dataTransfer.files?.[0] || null;
                    void handlePickCvFile(dropped);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full block rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:border-zinc-500 hover:bg-zinc-100/60 transition p-8 text-center cursor-pointer"
                >
                  <FileUp className="h-7 w-7 mx-auto text-zinc-700 mb-2" />
                  <div className="text-sm font-semibold text-zinc-900">
                    Tarik &amp; lepas file CV Anda di sini
                  </div>
                  <div className="text-xs text-zinc-500 mt-1">
                    atau klik untuk memilih file PDF / DOCX (maks. 4 MB)
                  </div>
                </button>
              )}

              <Button
                type="submit"
                size="lg"
                loading={submitting}
                disabled={!cvFile}
                className="w-full min-h-[44px]"
              >
                {submitting ? "Memproses CV..." : "Kirim CV Sekarang"}
              </Button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium text-zinc-700">
                Nama Lengkap *
              </label>
              <Input
                required
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Sesuai KTP"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                Email Aktif *
              </label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                No. WhatsApp *
              </label>
              <Input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812xxxxxxxx"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                Domisili (Kota) *
              </label>
              <Input
                required
                value={lokasi}
                onChange={(e) => setLokasi(e.target.value)}
                placeholder="Contoh: Makassar, Sulawesi Selatan"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                Ekspektasi Gaji (Rp)
              </label>
              <Input
                value={gajiRaw}
                onChange={(e) => setGajiRaw(e.target.value)}
                placeholder="Contoh: Rp 4.500.000"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Usia</label>
              <Input
                type="number"
                min={16}
                max={75}
                value={usia}
                onChange={(e) => setUsia(e.target.value)}
                placeholder="Contoh: 25"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                Gender
              </label>
              <Select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
              >
                <option value="">Pilih...</option>
                <option value="Perempuan">Perempuan</option>
                <option value="Laki-laki">Laki-laki</option>
              </Select>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium text-zinc-700">
                Pendidikan Terakhir & Jurusan *
              </label>
              <Input
                required
                value={pendidikan}
                onChange={(e) => setPendidikan(e.target.value)}
                placeholder="Contoh: S1 Akuntansi, Universitas Hasanuddin"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                Lama Pengalaman Kerja (Tahun)
              </label>
              <Input
                type="number"
                step="0.5"
                min={0}
                value={expYears}
                onChange={(e) => setExpYears(e.target.value)}
                placeholder="Contoh: 2"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">
                Skill / Software Utama
              </label>
              <Input
                value={skillKriteria}
                onChange={(e) => setSkillKriteria(e.target.value)}
                placeholder="Excel, Accurate, Pajak"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-medium text-zinc-700">
                Ringkasan Pengalaman Kerja
              </label>
              <Textarea
                rows={3}
                value={pengalamanKerja}
                onChange={(e) => setPengalamanKerja(e.target.value)}
                placeholder="Jabatan terakhir, nama perusahaan, dan tugas utama..."
              />
            </div>
          </div>

          {questions.length > 0 && (
            <div className="pt-3 border-t border-zinc-200 space-y-3">
              <div className="text-xs font-semibold text-zinc-800">
                Pertanyaan Screening HR
              </div>
              {questions.map((q) => (
                <div key={q.id} className="space-y-1">
                  <label className="text-xs text-zinc-700 block">
                    {q.label} {q.required ? "*" : ""}
                  </label>
                  <Input
                    required={q.required}
                    value={answers[q.id] || ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [q.id]: e.target.value,
                      }))
                    }
                    placeholder="Jawaban Anda..."
                  />
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 space-y-1.5">
            <label className="text-xs font-medium text-zinc-700 block">
              Upload CV (PDF atau DOCX, maks. 4 MB)
            </label>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 hover:border-zinc-500 p-4 text-xs text-zinc-600 cursor-pointer"
            >
              <FileUp className="h-4 w-4 text-zinc-700" />
              <span>
                {cvFile
                  ? `${cvFile.name} (${(cvFile.size / 1024).toFixed(0)} KB)`
                  : "Klik untuk memilih file CV Anda"}
              </span>
            </button>
          </div>

              <Button
                type="submit"
                size="lg"
                loading={submitting}
                className="w-full min-h-[44px]"
              >
                Kirim Lamaran Sekarang
              </Button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
