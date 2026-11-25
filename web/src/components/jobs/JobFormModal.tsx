"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { JobRecord, JobStatus, ScreeningQuestion } from "@/lib/types";

export interface CopyableJobOption {
  id: string;
  title: string;
  screening_questions?: ScreeningQuestion[];
}

export function JobFormModal({
  open,
  onClose,
  editingJob,
  copyableJobs = [],
  isAdmin = false,
  onSaved,
  onDeleted,
}: {
  open: boolean;
  onClose: () => void;
  editingJob?: JobRecord | null;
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
  const [copyFromJobId, setCopyFromJobId] = React.useState("");
  const [questions, setQuestions] = React.useState<ScreeningQuestion[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setCopyFromJobId("");
    if (editingJob) {
      setTitle(editingJob.title);
      setDepartment(editingJob.department || "");
      setLocation(editingJob.location || "");
      setDescription(editingJob.description || "");
      setStatus(editingJob.status);
      setQuestions(
        Array.isArray(editingJob.screening_questions)
          ? editingJob.screening_questions
          : []
      );
    } else {
      setTitle("");
      setDepartment("");
      setLocation("");
      setDescription("");
      setStatus("active");
      setQuestions([
        {
          id: "q1",
          label: "Berapa tahun pengalaman Anda di bidang ini?",
          required: true,
        },
      ]);
    }
  }, [open, editingJob]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const isEdit = Boolean(editingJob);
      const endpoint = isEdit ? `/api/jobs/${editingJob!.id}` : "/api/jobs";
      const method = isEdit ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          department: department.trim(),
          location: location.trim(),
          description: description.trim(),
          status,
          ...(!isEdit && copyFromJobId
            ? { copy_criteria_from_job_id: copyFromJobId }
            : {}),
          screening_questions: questions.filter((q) => q.label.trim()),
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
      title={editingJob ? "Edit Lowongan" : "Buat Lowongan Baru"}
      subtitle="Atur informasi posisi, status penerimaan, dan pertanyaan formulir lamaran online."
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
              Salin Syarat Skor &amp; Pertanyaan dari Lowongan Lain (Opsional)
            </label>
            <Select
              id="copy-job-criteria-select"
              compact
              value={copyFromJobId}
              onChange={(e) => {
                const nextId = e.target.value;
                setCopyFromJobId(nextId);
                const src = copyableJobs.find((j) => j.id === nextId);
                if (
                  src &&
                  Array.isArray(src.screening_questions) &&
                  src.screening_questions.length > 0
                ) {
                  setQuestions(
                    src.screening_questions.map((q, idx) => ({
                      id: `q${Date.now()}_${idx}`,
                      label: q.label,
                      required: q.required,
                    }))
                  );
                }
              }}
            >
              <option value="">Mulai dari kriteria kosong</option>
              {copyableJobs.map((j) => (
                <option key={j.id} value={j.id}>
                  Salin dari: {j.title}
                </option>
              ))}
            </Select>
            <p className="text-[11px] text-zinc-500">
              Syarat penyaringan dan pertanyaan form akan disalin dan tetap bisa
              diubah nanti.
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
            Deskripsi Singkat (Tampil di Smart Apply Link)
          </label>
          <Textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ringkasan tanggung jawab dan kualifikasi utama posisi ini..."
          />
        </div>

        <div className="space-y-2 pt-2 border-t border-zinc-200">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-zinc-800">
                Pertanyaan Screening di Smart Apply Link
              </div>
              <div className="text-[11px] text-zinc-500">
                Pelamar dari Facebook / LinkedIn / WA akan menjawab pertanyaan
                ini sebelum mengirim CV.
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                setQuestions((prev) => [
                  ...prev,
                  {
                    id: `q${Date.now()}`,
                    label: "",
                    required: false,
                  },
                ])
              }
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah</span>
            </Button>
          </div>

          <div className="space-y-2">
            {questions.map((q, idx) => (
              <div
                key={q.id}
                className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2"
              >
                <Input
                  compact
                  value={q.label}
                  onChange={(e) =>
                    setQuestions((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, label: e.target.value } : item
                      )
                    )
                  }
                  placeholder="Tulis pertanyaan screening HR..."
                />
                <label className="inline-flex items-center gap-1 text-[11px] text-zinc-600 whitespace-nowrap cursor-pointer">
                  <input
                    type="checkbox"
                    checked={q.required}
                    onChange={(e) =>
                      setQuestions((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, required: e.target.checked }
                            : item
                        )
                      )
                    }
                    className="rounded accent-zinc-900"
                  />
                  <span>Wajib</span>
                </label>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Hapus pertanyaan"
                  onClick={() =>
                    setQuestions((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                </Button>
              </div>
            ))}
          </div>
        </div>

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
