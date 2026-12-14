"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  FileUp,
  MapPin,
  ShieldCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatFileSizeMb, UPLOAD_LIMITS } from "@/lib/app-config";
import { compressImageCvFile } from "@/lib/image-compress";
import {
  APPLY_FIELD_META,
  APPLY_FIELD_ORDER,
} from "@/lib/job-intake";
import type {
  ApplyFieldsSettings,
  ScreeningQuestion,
} from "@/lib/types";

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function PublicApplyForm({
  applyCode,
  jobTitle,
  department,
  location,
  description,
  sourceParam,
  closesAtLabel,
  applyFields,
  screeningQuestions,
}: {
  applyCode: string;
  jobTitle: string;
  department: string;
  location: string;
  description: string;
  sourceParam: string;
  closesAtLabel?: string;
  applyFields: ApplyFieldsSettings;
  screeningQuestions: ScreeningQuestion[];
}) {
  const [applicantPhone, setApplicantPhone] = React.useState("");
  const [applicantName, setApplicantName] = React.useState("");
  const [applicantEmail, setApplicantEmail] = React.useState("");
  const [applicantLocation, setApplicantLocation] = React.useState("");
  const [applicantSalary, setApplicantSalary] = React.useState("");
  const [questionAnswers, setQuestionAnswers] = React.useState<
    Record<string, string>
  >({});

  const [cvFile, setCvFile] = React.useState<File | null>(null);
  const [honeypot, setHoneypot] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [submitted, setSubmitted] = React.useState(false);
  const [referenceCode, setReferenceCode] = React.useState<string | null>(null);
  const [submittedLabel, setSubmittedLabel] = React.useState("");
  const [submittedPhone, setSubmittedPhone] = React.useState("");
  const [submittedAt, setSubmittedAt] = React.useState("");
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const cvBytesRef = React.useRef<ArrayBuffer | null>(null);
  const storageKey = `cvr_applied_${applyCode}`;

  const enabledFields = APPLY_FIELD_ORDER.filter(
    (key) => applyFields[key]?.enabled
  );
  const hasExtraInputs =
    enabledFields.length > 0 || screeningQuestions.length > 0;
  const hasOnlyPhone =
    enabledFields.length === 1 &&
    enabledFields[0] === "phone" &&
    screeningQuestions.length === 0;

  React.useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        referenceCode?: string;
        submittedLabel?: string;
        submittedPhone?: string;
        submittedAt?: string;
      };
      if (saved?.referenceCode) {
        setReferenceCode(saved.referenceCode);
        setSubmittedLabel(saved.submittedLabel || "");
        setSubmittedPhone(saved.submittedPhone || "");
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

  function detectMagicKind(
    bytes: ArrayBuffer
  ): "pdf" | "docx" | "jpg" | "png" | "webp" | null {
    const view = new Uint8Array(bytes.slice(0, 12));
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
    if (
      view.length >= 3 &&
      view[0] === 0xff &&
      view[1] === 0xd8 &&
      view[2] === 0xff
    ) {
      return "jpg";
    }
    if (
      view.length >= 8 &&
      view[0] === 0x89 &&
      view[1] === 0x50 &&
      view[2] === 0x4e &&
      view[3] === 0x47 &&
      view[4] === 0x0d &&
      view[5] === 0x0a &&
      view[6] === 0x1a &&
      view[7] === 0x0a
    ) {
      return "png";
    }
    if (
      view.length >= 12 &&
      view[0] === 0x52 &&
      view[1] === 0x49 &&
      view[2] === 0x46 &&
      view[3] === 0x46 &&
      view[8] === 0x57 &&
      view[9] === 0x45 &&
      view[10] === 0x42 &&
      view[11] === 0x50
    ) {
      return "webp";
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

    const readyFile = picked.type.startsWith("image/")
      ? await compressImageCvFile(picked)
      : picked;

    if (readyFile.size > UPLOAD_LIMITS.cvParseMaxBytes) {
      cvBytesRef.current = null;
      setCvFile(null);
      setErrorMsg(
        `Ukuran file "${readyFile.name}" (${formatFileSizeMb(readyFile.size)}) sudah melebihi batas maksimal ${UPLOAD_LIMITS.cvParseMaxMb} MB. Silakan kompres file CV atau pilih file yang lebih kecil.`
      );
      return;
    }

    let bytes: ArrayBuffer;
    try {
      bytes = await readyFile.arrayBuffer();
    } catch {
      cvBytesRef.current = null;
      setCvFile(null);
      setErrorMsg(
        "File tidak dapat dibaca dari perangkat. Simpan file CV ke penyimpanan lokal lalu pilih ulang."
      );
      return;
    }

    const magicKind = detectMagicKind(bytes);
    const lowerName = readyFile.name.toLowerCase();
    const isPdfMime = readyFile.type === "application/pdf";
    const isDocxMime =
      readyFile.type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const isJpgMime =
      readyFile.type === "image/jpeg" || readyFile.type === "image/jpg";
    const isPngMime = readyFile.type === "image/png";
    const isWebpMime = readyFile.type === "image/webp";
    const isPdf = magicKind === "pdf" || lowerName.endsWith(".pdf") || isPdfMime;
    const isDocx =
      magicKind === "docx" || lowerName.endsWith(".docx") || isDocxMime;
    const isJpg =
      magicKind === "jpg" ||
      lowerName.endsWith(".jpg") ||
      lowerName.endsWith(".jpeg") ||
      isJpgMime;
    const isPng = magicKind === "png" || lowerName.endsWith(".png") || isPngMime;
    const isWebp =
      magicKind === "webp" || lowerName.endsWith(".webp") || isWebpMime;

    if (!magicKind || (!isPdf && !isDocx && !isJpg && !isPng && !isWebp)) {
      cvBytesRef.current = null;
      setCvFile(null);
      setErrorMsg(
        "Hanya file PDF, DOCX, atau gambar CV (JPG, PNG, WebP) yang diperbolehkan."
      );
      return;
    }

    const hasKnownExt =
      lowerName.endsWith(".pdf") ||
      lowerName.endsWith(".docx") ||
      lowerName.endsWith(".jpg") ||
      lowerName.endsWith(".jpeg") ||
      lowerName.endsWith(".png") ||
      lowerName.endsWith(".webp");
    const normalizedName = hasKnownExt
      ? picked.name
      : `${picked.name || "cv"}.${magicKind}`;
    const resolvedType =
      magicKind === "pdf"
        ? "application/pdf"
        : magicKind === "docx"
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : magicKind === "png"
            ? "image/png"
            : magicKind === "webp"
              ? "image/webp"
              : "image/jpeg";

    cvBytesRef.current = bytes;
    const stableFile = new File([bytes], normalizedName, { type: resolvedType });
    setCvFile(stableFile);
    setErrorMsg(null);
  }

  function validateBeforeSubmit(): string | null {
    if (applyFields.phone.enabled) {
      const trimmedPhone = applicantPhone.trim();
      const digits = trimmedPhone.replace(/\D/g, "");
      if (applyFields.phone.required && !trimmedPhone) {
        return "Nomor WhatsApp aktif wajib diisi.";
      }
      if (trimmedPhone && (digits.length < 9 || digits.length > 15)) {
        return "Masukkan nomor WhatsApp aktif yang valid (contoh: 081234567890).";
      }
    }

    if (applyFields.full_name.enabled) {
      const trimmedName = applicantName.trim();
      if (applyFields.full_name.required && trimmedName.length < 2) {
        return "Nama lengkap wajib diisi.";
      }
    }

    if (applyFields.email.enabled) {
      const trimmedEmail = applicantEmail.trim();
      if (applyFields.email.required && !trimmedEmail) {
        return "Email aktif wajib diisi.";
      }
      if (trimmedEmail && !isValidEmailFormat(trimmedEmail)) {
        return "Format alamat email belum valid.";
      }
    }

    if (
      applyFields.location.enabled &&
      applyFields.location.required &&
      applicantLocation.trim().length < 2
    ) {
      return "Domisili atau kota saat ini wajib diisi.";
    }

    if (
      applyFields.expected_salary.enabled &&
      applyFields.expected_salary.required &&
      !applicantSalary.trim()
    ) {
      return "Ekspektasi gaji wajib diisi.";
    }

    for (const q of screeningQuestions) {
      if (q.required && !(questionAnswers[q.id] || "").trim()) {
        return `Pertanyaan wajib dijawab: ${q.label}`;
      }
    }

    if (!cvFile) {
      return "Silakan pilih atau tarik file CV Anda terlebih dahulu.";
    }

    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const validationError = validateBeforeSubmit();
    if (validationError || !cvFile) {
      setErrorMsg(
        validationError || "Silakan pilih atau tarik file CV Anda terlebih dahulu."
      );
      return;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setErrorMsg(
        "Perangkat sedang tidak terhubung ke internet. Periksa koneksi Anda lalu coba lagi."
      );
      return;
    }

    const cleanAnswers: Record<string, string> = {};
    for (const q of screeningQuestions) {
      const val = (questionAnswers[q.id] || "").trim();
      if (val) cleanAnswers[q.id] = val;
    }

    setSubmitting(true);

    try {
      const form = new FormData();
      form.append("mode", "cv");
      form.append("source", sourceParam || "apply_link");
      form.append("company_website", honeypot);
      form.append("cv_file", cvFile);
      if (applyFields.phone.enabled && applicantPhone.trim()) {
        form.append("applicant_phone", applicantPhone.trim());
      }
      if (applyFields.full_name.enabled && applicantName.trim()) {
        form.append("applicant_name", applicantName.trim());
      }
      if (applyFields.email.enabled && applicantEmail.trim()) {
        form.append("applicant_email", applicantEmail.trim());
      }
      if (applyFields.location.enabled && applicantLocation.trim()) {
        form.append("applicant_location", applicantLocation.trim());
      }
      if (applyFields.expected_salary.enabled && applicantSalary.trim()) {
        form.append("applicant_salary", applicantSalary.trim());
      }
      if (Object.keys(cleanAnswers).length > 0) {
        form.append("question_answers", JSON.stringify(cleanAnswers));
      }

      let res: Response;
      try {
        res = await fetchWithTimeout(
          `/api/public/apply/${applyCode}`,
          {
            method: "POST",
            body: form,
          },
          25_000
        );
      } catch (networkErr) {
        if (cvFile.size <= Math.min(3 * 1024 * 1024, UPLOAD_LIMITS.cvParseMaxBytes)) {
          const bytes = cvBytesRef.current ?? (await cvFile.arrayBuffer());
          res = await fetchWithTimeout(
            `/api/public/apply/${applyCode}`,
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
                applicant_phone: applyFields.phone.enabled
                  ? applicantPhone.trim()
                  : "",
                applicant_name: applyFields.full_name.enabled
                  ? applicantName.trim()
                  : "",
                applicant_email: applyFields.email.enabled
                  ? applicantEmail.trim()
                  : "",
                applicant_location: applyFields.location.enabled
                  ? applicantLocation.trim()
                  : "",
                applicant_salary: applyFields.expected_salary.enabled
                  ? applicantSalary.trim()
                  : "",
                question_answers: cleanAnswers,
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
              ? `Ukuran file CV sudah melebihi batas maksimal ${UPLOAD_LIMITS.cvParseMaxMb} MB. Silakan kompres file CV atau pilih file yang lebih kecil.`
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
      const label = cvFile.name || "CV Terunggah";
      const refCode = data?.referenceCode || null;
      const phoneSummary = applyFields.phone.enabled
        ? applicantPhone.trim()
        : "";
      setReferenceCode(refCode);
      setSubmittedLabel(label);
      setSubmittedPhone(phoneSummary);
      setSubmittedAt(receivedDate);
      setSubmitted(true);
      try {
        window.sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            referenceCode: refCode,
            submittedLabel: label,
            submittedPhone: phoneSummary,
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
    setApplicantPhone("");
    setApplicantName("");
    setApplicantEmail("");
    setApplicantLocation("");
    setApplicantSalary("");
    setQuestionAnswers({});
    setReferenceCode(null);
    setSubmittedLabel("");
    setSubmittedPhone("");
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
            {submittedPhone ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500">WhatsApp</span>
                <span className="font-mono-num font-semibold text-zinc-900 text-right">
                  {submittedPhone}
                </span>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">Dokumen CV</span>
              <span className="font-semibold text-zinc-900 text-right truncate max-w-[240px]">
                {submittedLabel || cvFile?.name || "CV Terunggah"}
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-zinc-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Portal Rekrutmen
              </span>
              {closesAtLabel ? (
                <span className="text-[11px] font-medium text-zinc-600">
                  Batas kirim CV: {closesAtLabel}
                </span>
              ) : null}
            </div>
            <div className="inline-flex items-center rounded-md bg-zinc-100 border border-zinc-200 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-800">
              Drop CV
            </div>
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
          className="rounded-xl border border-zinc-200 bg-white p-6 space-y-5 shadow-xs"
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
            accept=".pdf,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const picked = e.target.files?.[0] || null;
              void handlePickCvFile(picked);
              e.target.value = "";
            }}
            className="hidden"
          />

          <div className="space-y-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-zinc-900">
                {hasExtraInputs ? "Lengkapi Data & Kirim CV" : "Kirim CV Anda"}
              </div>
              <p className="text-xs text-zinc-500 leading-relaxed">
                {hasOnlyPhone
                  ? `Isi nomor WhatsApp aktif Anda lalu unggah file CV (PDF, DOCX, atau foto JPG/PNG maks. ${UPLOAD_LIMITS.cvParseMaxMb} MB).`
                  : hasExtraInputs
                    ? `Isi informasi singkat di bawah lalu unggah file CV (PDF, DOCX, atau foto JPG/PNG maks. ${UPLOAD_LIMITS.cvParseMaxMb} MB).`
                    : `Cukup unggah file CV Anda (PDF, DOCX, atau foto JPG/PNG maks. ${UPLOAD_LIMITS.cvParseMaxMb} MB). Tidak perlu mengisi formulir panjang.`}
              </p>
            </div>

            {enabledFields.length > 0 && (
              <div className="space-y-3">
                {enabledFields.map((key) => {
                  const cfg = applyFields[key];
                  const meta = APPLY_FIELD_META[key];
                  const fieldId = `apply-${key}-${applyCode}`;

                  if (key === "phone") {
                    return (
                      <div key={key} className="space-y-1">
                        <label
                          htmlFor={fieldId}
                          className="text-xs font-medium text-zinc-800 block"
                        >
                          {meta.label}{" "}
                          {cfg.required ? (
                            <span className="text-rose-600">*</span>
                          ) : (
                            <span className="text-zinc-400 font-normal">
                              (Opsional)
                            </span>
                          )}
                        </label>
                        <Input
                          id={fieldId}
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          required={cfg.required}
                          maxLength={25}
                          value={applicantPhone}
                          onChange={(e) => {
                            setApplicantPhone(e.target.value);
                            if (errorMsg) setErrorMsg(null);
                          }}
                          placeholder={meta.placeholder}
                          className="min-h-[44px]"
                        />
                        <p className="text-[11px] text-zinc-500">
                          Digunakan tim HR untuk menghubungi undangan
                          interview.
                        </p>
                      </div>
                    );
                  }

                  const valueMap: Record<
                    Exclude<typeof key, "phone">,
                    {
                      val: string;
                      set: (v: string) => void;
                      type: string;
                      autoComplete?: string;
                    }
                  > = {
                    full_name: {
                      val: applicantName,
                      set: setApplicantName,
                      type: "text",
                      autoComplete: "name",
                    },
                    location: {
                      val: applicantLocation,
                      set: setApplicantLocation,
                      type: "text",
                      autoComplete: "address-level2",
                    },
                    expected_salary: {
                      val: applicantSalary,
                      set: setApplicantSalary,
                      type: "text",
                    },
                    email: {
                      val: applicantEmail,
                      set: setApplicantEmail,
                      type: "email",
                      autoComplete: "email",
                    },
                  };
                  const binding = valueMap[key];

                  return (
                    <div key={key} className="space-y-1">
                      <label
                        htmlFor={fieldId}
                        className="text-xs font-medium text-zinc-800 block"
                      >
                        {meta.label}{" "}
                        {cfg.required ? (
                          <span className="text-rose-600">*</span>
                        ) : (
                          <span className="text-zinc-400 font-normal">
                            (Opsional)
                          </span>
                        )}
                      </label>
                      <Input
                        id={fieldId}
                        type={binding.type}
                        autoComplete={binding.autoComplete}
                        required={cfg.required}
                        maxLength={140}
                        value={binding.val}
                        onChange={(e) => {
                          binding.set(e.target.value);
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder={meta.placeholder}
                        className="min-h-[44px]"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {screeningQuestions.length > 0 && (
              <div className="space-y-3 pt-1">
                {screeningQuestions.map((q) => {
                  const qId = `apply-q-${q.id}`;
                  return (
                    <div key={q.id} className="space-y-1">
                      <label
                        htmlFor={qId}
                        className="text-xs font-medium text-zinc-800 block leading-snug"
                      >
                        {q.label}{" "}
                        {q.required ? (
                          <span className="text-rose-600">*</span>
                        ) : (
                          <span className="text-zinc-400 font-normal">
                            (Opsional)
                          </span>
                        )}
                      </label>
                      <Input
                        id={qId}
                        type="text"
                        required={q.required}
                        maxLength={600}
                        value={questionAnswers[q.id] || ""}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setQuestionAnswers((prev) => ({
                            ...prev,
                            [q.id]: nextVal,
                          }));
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder="Tulis jawaban singkat Anda..."
                        className="min-h-[44px]"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-zinc-800">
                File CV (PDF, DOCX, atau Foto) <span className="text-rose-600">*</span>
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
                    atau klik untuk memilih file PDF, DOCX, atau foto JPG/PNG
                    (maks. 4 MB)
                  </div>
                </button>
              )}
            </div>

            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Tips dari HP: pastikan foto atau scan CV terlihat jelas dan tidak
              buram agar data Anda terbaca lengkap.
            </p>

            <Button
              type="submit"
              size="lg"
              loading={submitting}
              disabled={submitting}
              className="w-full min-h-[44px]"
            >
              {submitting ? "Mengunggah CV..." : "Kirim CV Sekarang"}
            </Button>

            <div className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-[11px] text-zinc-500 leading-relaxed">
              <ShieldCheck
                className="h-4 w-4 text-zinc-600 shrink-0 mt-0.5"
                strokeWidth={1.75}
              />
              <span>
                Dokumen CV Anda disimpan aman dan hanya digunakan oleh tim HR
                untuk keperluan proses rekrutmen posisi ini.
              </span>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
