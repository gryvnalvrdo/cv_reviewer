"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { extractJobIntakeSettings } from "@/lib/job-intake";
import type { JobRecord, JobStatus } from "@/lib/types";

export interface CopyableJobOption {
  id: string;
  title: string;
}

export function JobFormModal({
  open,
  onClose,
  editingJob,
  duplicateFromJob = null,
  copyableJobs = [],
  isAdmin = false,
  onSaved,
  onDeleted,
}: {
  open: boolean;
  onClose: () => void;
  editingJob?: JobRecord | null;
  duplicateFromJob?: JobRecord | null;
  copyableJobs?: CopyableJobOption[];
  isAdmin?: boolean;
  onSaved: (job: JobRecord, isEdit: boolean) => void;
  onDeleted?: (jobId: string) => void;
}) {
  const { showToast } = useToast();
  const [title, setTitle] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [status, setStatus] = React.useState<JobStatus>("active");
  const [closesAt, setClosesAt] = React.useState("");
  const [maxApplicants, setMaxApplicants] = React.useState("");
  const [copyFromJobId, setCopyFromJobId] = React.useState("");
  const [autoGenerateCriteria, setAutoGenerateCriteria] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    if (editingJob) {
      const intake = extractJobIntakeSettings(editingJob.criteria);
      setTitle(editingJob.title);
      setDepartment(editingJob.department || "");
      setLocation(editingJob.location || "");
      setDescription(editingJob.description || "");
      setStatus(editingJob.status);
      setClosesAt(intake.closes_at);
      setMaxApplicants(
        intake.max_applicants > 0 ? String(intake.max_applicants) : ""
      );
      setCopyFromJobId("");
      setAutoGenerateCriteria(true);
    } else if (duplicateFromJob) {
      setTitle(`${duplicateFromJob.title} (Gelombang Baru)`);
      setDepartment(duplicateFromJob.department || "");
      setLocation(duplicateFromJob.location || "");
      setDescription(duplicateFromJob.description || "");
      setStatus("active");
      setClosesAt("");
      setMaxApplicants("");
      setCopyFromJobId(duplicateFromJob.id);
      setAutoGenerateCriteria(false);
    } else {
      setTitle("");
      setDepartment("");
      setLocation("");
      setDescription("");
      setStatus("active");
      setClosesAt("");
      setMaxApplicants("");
      setCopyFromJobId("");
      setAutoGenerateCriteria(true);
    }
  }, [open, editingJob, duplicateFromJob]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const isEdit = Boolean(editingJob);
      const endpoint = isEdit ? `/api/jobs/${editingJob!.id}` : "/api/jobs";
      const method = isEdit ? "PATCH" : "POST";

      const parsedMax = maxApplicants.trim()
        ? Math.max(0, parseInt(maxApplicants.trim(), 10) || 0)
        : 0;
      const intakePayload =
        isEdit || closesAt.trim() || parsedMax > 0
          ? {
              closes_at: closesAt.trim(),
              max_applicants: parsedMax,
            }
          : undefined;

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          department: department.trim(),
          location: location.trim(),
          description: description.trim(),
          status,
          ...(intakePayload ? { intake_settings: intakePayload } : {}),
          ...(!isEdit && copyFromJobId
            ? { copy_criteria_from_job_id: copyFromJobId }
            : !isEdit
              ? { auto_generate_criteria: autoGenerateCriteria }
              : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menyimpan lowongan.", "error");
        return;
      }
      showToast(
        isEdit
          ? `Lowongan "${data.job.title}" diperbarui.`
          : `Lowongan "${data.job.title}" berhasil dibuat.`,
        "success"
      );
      onSaved(data.job, isEdit);
      onClose();
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteJob() {
    if (!editingJob) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/jobs/${editingJob.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal menghapus lowongan.", "error");
        return;
      }
      showToast(
        `Lowongan "${editingJob.title}" dihapus permanen.`,
        "success"
      );
      onDeleted?.(editingJob.id);
      onClose();
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        editingJob
          ? "Edit Lowongan"
          : duplicateFromJob
            ? `Duplikat Lowongan: ${duplicateFromJob.title}`
            : "Buat Lowongan Baru"
      }
      subtitle="Atur informasi posisi, deskripsi singkat, batas QR, dan status penerimaan."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            variant="primary"
            loading={saving}
            onClick={() => {
              const form = document.getElementById(
                "job-form-modal"
              ) as HTMLFormElement | null;
              form?.requestSubmit();
            }}
          >
            {editingJob ? "Simpan Perubahan" : "Buat Lowongan"}
          </Button>
        </>
      }
    >
      <form id="job-form-modal" onSubmit={handleSubmit} className="space-y-4">
        {!editingJob && copyableJobs.length > 0 && (
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-3 space-y-1.5">
            <label
              htmlFor="copy-job-criteria-select"
              className="text-xs font-medium text-zinc-700 block"
            >
              Salin Syarat Skor dari Lowongan Lain (Opsional)
            </label>
            <Select
              id="copy-job-criteria-select"
              compact
              value={copyFromJobId}
              onChange={(e) => setCopyFromJobId(e.target.value)}
            >
              <option value="">Mulai dari kriteria kosong</option>
              {copyableJobs.map((j) => (
                <option key={j.id} value={j.id}>
                  Salin dari: {j.title}
                </option>
              ))}
            </Select>
            <p className="text-[11px] text-zinc-500">
              Syarat penyaringan disalin ke kotak baru dengan QR yang bersih dan
              tetap bisa diubah nanti.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Nama Posisi / Lowongan *
            </label>
            <Input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Finance & Accounting"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Divisi / Departemen
            </label>
            <Input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Contoh: Finance"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Lokasi Penempatan
            </label>
            <Input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Contoh: Makassar"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Status Lowongan
            </label>
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as JobStatus)}
            >
              <option value="active">Aktif (Menerima Pelamar)</option>
              <option value="draft">Draft (Internal)</option>
              <option value="closed">Ditutup</option>
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-zinc-700">
            Deskripsi Singkat (Tampil di Halaman Drop CV)
          </label>
          <Textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ringkasan tanggung jawab dan kualifikasi utama posisi ini..."
          />
        </div>

        <details
          open={Boolean(closesAt || maxApplicants)}
          className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2.5 text-xs"
        >
          <summary className="cursor-pointer font-semibold text-zinc-800">
            Pengaturan Batas QR (Opsional)
          </summary>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="job-form-closes-at"
                className="text-xs font-medium text-zinc-700 block"
              >
                Batas Tanggal Tutup Otomatis
              </label>
              <Input
                id="job-form-closes-at"
                compact
                type="date"
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="job-form-max-applicants"
                className="text-xs font-medium text-zinc-700 block"
              >
                Batas Kuota Pelamar
              </label>
              <Input
                id="job-form-max-applicants"
                compact
                type="number"
                min={0}
                max={100000}
                placeholder="0 = tanpa batas"
                value={maxApplicants}
                onChange={(e) => setMaxApplicants(e.target.value)}
              />
            </div>
          </div>
        </details>

        {!editingJob && !copyFromJobId && (
          <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoGenerateCriteria}
              onChange={(e) => setAutoGenerateCriteria(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-zinc-900"
            />
            <div className="text-xs">
              <div className="font-semibold text-zinc-800">
                Buat syarat penilaian awal otomatis dari judul, lokasi, dan
                deskripsi loker
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">
                Pelamar yang masuk langsung mendapat skor kecocokan dan syarat
                tetap bisa disesuaikan kapan saja.
              </div>
            </div>
          </label>
        )}

        {editingJob && isAdmin && (
          <div className="pt-3 border-t border-zinc-200 space-y-2">
            {!confirmDelete ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2.5">
                <div className="text-xs text-rose-900">
                  <div className="font-semibold">Hapus Lowongan Permanen</div>
                  <div className="text-[11px] text-rose-700">
                    Jika posisi hanya sudah terisi, gunakan status Ditutup agar
                    data pelamar tetap aman.
                  </div>
                </div>
                <Button
                  variant="destructive-outline"
                  size="sm"
                  onClick={() => setConfirmDelete(true)}
                >
                  Hapus Lowongan
                </Button>
              </div>
            ) : (
              <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 space-y-2 text-xs text-rose-900">
                <div>
                  Seluruh data pelamar dan file CV pada lowongan{" "}
                  <strong>{editingJob.title}</strong> akan ikut dihapus permanen.
                  Lanjutkan?
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Batal
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    loading={deleting}
                    onClick={handleDeleteJob}
                  >
                    Ya, Hapus Permanen
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
