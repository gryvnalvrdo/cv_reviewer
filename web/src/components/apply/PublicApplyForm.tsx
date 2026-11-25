"use client";

import * as React from "react";
import { CheckCircle2, FileUp, MapPin } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import type { ScreeningQuestion } from "@/lib/types";

export function PublicApplyForm({
  slug,
  jobTitle,
  department,
  location,
  description,
  questions,
  sourceParam,
}: {
  slug: string;
  jobTitle: string;
  department: string;
  location: string;
  description: string;
  questions: ScreeningQuestion[];
  sourceParam: string;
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const infoText = questions
        .map((q) => `${q.label}\n${(answers[q.id] || "-").trim()}`)
        .join("\n\n");

      const form = new FormData();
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
      form.append("source", sourceParam || "apply_link");
      form.append("company_website", honeypot);
      if (cvFile) form.append("cv_file", cvFile);

      const res = await fetch(`/api/public/apply/${slug}`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal mengirim lamaran.");
        return;
      }
      setSubmitted(true);
    } catch {
      setErrorMsg("Koneksi gagal. Silakan coba beberapa saat lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    const receivedDate = new Date().toLocaleDateString("id-ID", {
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
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">Posisi</span>
              <span className="font-semibold text-zinc-900 text-right">
                {jobTitle}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">Nama Pelamar</span>
              <span className="font-semibold text-zinc-900 text-right">
                {nama}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">Status</span>
              <span className="font-medium text-emerald-700 text-right">
                Lamaran diterima · {receivedDate}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 py-8 px-4">
      <div className="max-w-xl mx-auto space-y-5">
        <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-2 shadow-xs">
          <div className="inline-flex items-center rounded-md bg-zinc-100 border border-zinc-200 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-800">
            Form Lamaran Resmi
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
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {errorMsg}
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
              Upload CV (PDF atau DOCX, maks. 5 MB)
            </label>
            <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 hover:border-zinc-500 p-4 text-xs text-zinc-600 cursor-pointer">
              <FileUp className="h-4 w-4 text-zinc-700" />
              <span>
                {cvFile
                  ? `${cvFile.name} (${(cvFile.size / 1024).toFixed(0)} KB)`
                  : "Klik untuk memilih file CV Anda"}
              </span>
              <input
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => setCvFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <Button
            type="submit"
            size="lg"
            loading={submitting}
            className="w-full min-h-[44px]"
          >
            Kirim Lamaran Sekarang
          </Button>
        </form>
      </div>
    </div>
  );
}
