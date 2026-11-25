"use client";

import * as React from "react";
import {
  Briefcase,
  Check,
  Copy,
  Download,
  FileUp,
  Link2,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

type GuideTopic = "glints" | "social" | "bulk" | "screening";

export function GuidePanel({
  onSwitchToUpload,
}: {
  onSwitchToUpload?: () => void;
}) {
  const { showToast } = useToast();
  const [topic, setTopic] = React.useState<GuideTopic>("glints");
  const [copiedCaption, setCopiedCaption] = React.useState(false);

  const sampleCaption = `Dibutuhkan Staff Finance & Accounting (Penempatan Makassar).
Kualifikasi: S1 Akuntansi, menguasai Excel & Accurate/Zahir.
Kirim lamaran & CV resmi Anda melalui link berikut:
https://DOMAIN-WEB-ANDA/apply/finance?src=facebook`;

  async function copyCaption() {
    await navigator.clipboard.writeText(sampleCaption);
    setCopiedCaption(true);
    showToast("Template caption loker disalin.", "success");
    setTimeout(() => setCopiedCaption(false), 2000);
  }

  const topics = [
    ["glints", "1. Glints & JobStreet (Ekstensi)", Briefcase],
    ["social", "2. Facebook & LinkedIn (Link Form & DM)", Link2],
    ["bulk", "3. Upload CV PDF / DOCX", FileUp],
    ["screening", "4. Tips Screening & WhatsApp", SlidersHorizontal],
  ] as const;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 rounded-xl border border-zinc-200 bg-white p-2 space-y-1">
        {topics.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTopic(key)}
            className={`w-full text-left flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              topic === key
                ? "bg-zinc-900 text-white"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="lg:col-span-8">
        {topic === "glints" && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4 text-xs text-zinc-700 leading-relaxed">
            <h2 className="text-base font-semibold text-zinc-900">
              Mengambil Pelamar dari Glints &amp; JobStreet Employer
            </h2>
            <ol className="list-decimal pl-5 space-y-2.5">
              <li>
                Klik tombol <strong>Unduh Ekstensi Chrome (.zip)</strong> di
                bawah ini, lalu klik kanan file hasil unduhan dan pilih{" "}
                <strong>Extract All</strong>.
              </li>
              <li>
                Di Google Chrome, buka{" "}
                <code className="font-mono-num">chrome://extensions</code>,
                aktifkan <strong>Developer mode</strong> di pojok kanan atas,
                klik <strong>Load unpacked</strong>, lalu pilih folder hasil
                ekstrak (cukup 1 kali per laptop HR).
              </li>
              <li>
                Kembali ke tab upload di halaman ini lalu klik{" "}
                <strong>Hubungkan Ekstensi Chrome (1 Klik)</strong> di kartu
                sebelah kanan.
              </li>
              <li>
                Buka daftar pelamar di Glints atau JobStreet Employer, pilih
                lowongan tujuan di ikon ekstensi, lalu klik{" "}
                <strong>Mulai Ambil &amp; Kirim ke Web</strong>.
              </li>
            </ol>
            <div className="pt-2 flex flex-wrap items-center gap-2">
              <a
                href="/downloads/cv-reviewer-extension.zip"
                download="cv-reviewer-extension.zip"
              >
                <Button variant="primary" size="sm">
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh Ekstensi Chrome (.zip)</span>
                </Button>
              </a>
              {onSwitchToUpload && (
                <Button variant="secondary" size="sm" onClick={onSwitchToUpload}>
                  <span>Kembali ke Halaman Upload</span>
                </Button>
              )}
            </div>
          </div>
        )}

        {topic === "social" && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4 text-xs text-zinc-700 leading-relaxed">
            <h2 className="text-base font-semibold text-zinc-900">
              2 Cara Menerima Pelamar dari Facebook, LinkedIn &amp; WhatsApp
            </h2>
            <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-4">
              <div className="font-semibold text-zinc-900">
                Opsi A (Paling Rapi): Pelamar Isi Formulir di Web Ini
              </div>
              <ol className="list-decimal pl-5 space-y-1.5">
                <li>
                  Buka menu <strong>Lowongan</strong> lalu klik{" "}
                  <strong>Link Form</strong> pada lowongan, atau salin dari
                  kartu Link Formulir Lamaran di sebelah kanan halaman upload.
                </li>
                <li>
                  Tempel link tersebut pada caption loker. Pelamar mengklik
                  link, mengisi biodata, menjawab pertanyaan screening, dan
                  mengunggah CV PDF sendiri.
                </li>
              </ol>
            </div>
            <div className="space-y-2 rounded-lg border border-zinc-200 bg-white p-4">
              <div className="font-semibold text-zinc-900">
                Opsi B: Pelamar Terlanjur Kirim File CV via DM / Chat
              </div>
              <p>
                Unduh file PDF/DOCX dari Facebook Messenger, LinkedIn DM, atau
                WhatsApp, lalu seret file ke tab{" "}
                <strong>Upload File PDF / DOCX</strong> di halaman ini agar
                otomatis dibaca dan masuk ke lowongan tujuan.
              </p>
            </div>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-800">
                  Contoh Caption Loker Siap Pakai
                </span>
                <Button variant="secondary" size="sm" onClick={copyCaption}>
                  {copiedCaption ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>Salin Teks</span>
                </Button>
              </div>
              <pre className="whitespace-pre-wrap text-[11px] text-zinc-700 font-sans">
                {sampleCaption}
              </pre>
            </div>
          </div>
        )}

        {topic === "bulk" && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4 text-xs text-zinc-700 leading-relaxed">
            <h2 className="text-base font-semibold text-zinc-900">
              Memasukkan File CV PDF / DOCX (Indonesia &amp; Inggris)
            </h2>
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                Pilih <strong>Tujuan Lowongan</strong> di pojok kanan atas dan{" "}
                <strong>Sumber</strong> (LinkedIn DM, Facebook Messenger, Email,
                WhatsApp, atau Upload Manual).
              </li>
              <li>
                Seret hingga 50 file PDF/DOCX sekaligus ke kotak upload. Sistem
                membaca bagian Summary, Education, Experience, Skills, serta
                mendeteksi ijazah S1/S2/D3 baik bahasa Indonesia maupun Inggris.
              </li>
              <li>
                Pelamar dengan email/nomor telepon yang sama otomatis
                digabungkan agar tidak ganda di dalam lowongan.
              </li>
            </ol>
          </div>
        )}

        {topic === "screening" && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4 text-xs text-zinc-700 leading-relaxed">
            <h2 className="text-base font-semibold text-zinc-900">
              Tips Screening Cepat, Jadwal &amp; Template WhatsApp
            </h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                Gunakan mode <strong>Daftar</strong> untuk menyaring cepat via
                filter kampus, <strong>Ada File CV</strong>, atau{" "}
                <strong>Sesuai Budget</strong>.
              </li>
              <li>
                Gunakan mode <strong>Fokus Review</strong> untuk menilai satu per
                satu pakai keyboard (<code className="font-mono-num">S</code>{" "}
                Shortlist, <code className="font-mono-num">I</code> Interview,{" "}
                <code className="font-mono-num">R</code> Tolak).
              </li>
              <li>
                Di tab <strong>Interview &amp; WA</strong>, pilih template pesan
                WhatsApp (Undangan Interview, Tes Praktik, Pengingat, atau Belum
                Lolos) serta catat jadwal wawancara dalam 1 klik.
              </li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
