"use client";

import * as React from "react";
import {
  AlertCircle,
  Bookmark,
  Check,
  Loader2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  Input,
  Select,
  TagInput,
  WeightInput,
} from "@/components/ui/Input";
import { DEFAULT_CRITERIA, mergeCriteria } from "@/lib/constants";
import type {
  CustomRule,
  KnockoutCriterionKey,
  ScreeningCriteria,
  ScreeningPresetRecord,
} from "@/lib/types";

type CriteriaTab = "basic" | "keywords" | "custom";

export function CriteriaPanel({
  criteria,
  onChange,
  activeMaxPoints,
  saveStatus = "idle",
  onRetrySave,
  onClose,
  jobId,
  hasJobDescription = false,
  onNotify,
}: {
  criteria: ScreeningCriteria;
  onChange: (next: ScreeningCriteria) => void;
  activeMaxPoints: number;
  saveStatus?: "idle" | "saving" | "saved" | "error";
  onRetrySave?: () => void;
  onClose?: () => void;
  jobId?: string;
  hasJobDescription?: boolean;
  onNotify?: (msg: string, type?: "success" | "error" | "info") => void;
}) {
  const [tab, setTab] = React.useState<CriteriaTab>("basic");
  const [showWeights, setShowWeights] = React.useState(false);
  const [presets, setPresets] = React.useState<ScreeningPresetRecord[]>([]);
  const [selectedPresetId, setSelectedPresetId] = React.useState("");
  const [savePresetOpen, setSavePresetOpen] = React.useState(false);
  const [presetName, setPresetName] = React.useState("");
  const [savingPreset, setSavingPreset] = React.useState(false);
  const [deletingPreset, setDeletingPreset] = React.useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = React.useState(false);
  const [confirmDeletePresetOpen, setConfirmDeletePresetOpen] =
    React.useState(false);
  const [advancedGlintsOpen, setAdvancedGlintsOpen] = React.useState(
    () =>
      criteria.active_status !== "Semua" || criteria.quality_filter !== "Semua"
  );
  const [suggesting, setSuggesting] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    async function loadPresets() {
      try {
        const res = await fetch("/api/presets");
        const data = await res.json().catch(() => null);
        if (active && res.ok && Array.isArray(data?.presets)) {
          setPresets(data.presets as ScreeningPresetRecord[]);
        }
      } catch {
      }
    }
    void loadPresets();
    return () => {
      active = false;
    };
  }, []);

  const requiredSet = React.useMemo(
    () => new Set<KnockoutCriterionKey>(criteria.required_criteria || []),
    [criteria.required_criteria]
  );

  function toggleRequired(key: KnockoutCriterionKey) {
    const next = new Set<KnockoutCriterionKey>(criteria.required_criteria || []);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    updateField("required_criteria", Array.from(next));
  }

  function renderRequiredToggle(key: KnockoutCriterionKey) {
    const active = requiredSet.has(key);
    return (
      <button
        type="button"
        onClick={() => toggleRequired(key)}
        title={
          active
            ? "Syarat mutlak aktif: pelamar yang gagal ditandai Gagal Wajib"
            : "Tandai sebagai syarat wajib lolos"
        }
        className={`rounded border px-1.5 py-0.5 text-[10px] transition cursor-pointer ${
          active
            ? "bg-rose-50 border-rose-300 text-rose-700 font-semibold"
            : "bg-white border-zinc-200 text-zinc-500 hover:text-zinc-900"
        }`}
      >
        {active ? "Wajib ✓" : "Wajib"}
      </button>
    );
  }

  async function handleSavePreset() {
    const trimmed = presetName.trim();
    if (trimmed.length < 2) {
      onNotify?.("Nama template minimal 2 karakter.", "error");
      return;
    }
    setSavingPreset(true);
    try {
      const res = await fetch("/api/presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, criteria }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.preset) {
        onNotify?.(data?.error || "Gagal menyimpan template syarat.", "error");
        return;
      }
      const saved = data.preset as ScreeningPresetRecord;
      setPresets((prev) =>
        [...prev.filter((p) => p.id !== saved.id), saved].sort((a, b) =>
          a.name.localeCompare(b.name, "id")
        )
      );
      setSelectedPresetId(saved.id);
      setPresetName("");
      setSavePresetOpen(false);
      onNotify?.(`Template syarat "${saved.name}" tersimpan.`, "success");
    } catch {
      onNotify?.("Gagal menghubungi server.", "error");
    } finally {
      setSavingPreset(false);
    }
  }

  async function handleDeletePreset() {
    if (!selectedPresetId) return;
    setDeletingPreset(true);
    try {
      const res = await fetch(
        `/api/presets?id=${encodeURIComponent(selectedPresetId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        onNotify?.(data?.error || "Gagal menghapus template syarat.", "error");
        return;
      }
      setPresets((prev) => prev.filter((p) => p.id !== selectedPresetId));
      setSelectedPresetId("");
      setConfirmDeletePresetOpen(false);
      onNotify?.("Template syarat dihapus.", "success");
    } catch {
      onNotify?.("Gagal menghubungi server.", "error");
    } finally {
      setDeletingPreset(false);
    }
  }

  async function handleAutoSuggest() {
    if (!jobId) return;
    setSuggesting(true);
    try {
      const res = await fetch(`/api/jobs/${jobId}/suggest-criteria`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.criteria) {
        onNotify?.(
          data?.error || "Gagal membuat saran syarat dari lowongan.",
          "error"
        );
        return;
      }
      onChange(mergeCriteria({ ...criteria, ...data.criteria }));
      onNotify?.(
        data.usedAi
          ? "Syarat diisi otomatis dari lowongan oleh AI."
          : "Syarat diekstrak otomatis dari info lowongan.",
        "success"
      );
    } catch {
      onNotify?.("Gagal menghubungi server.", "error");
    } finally {
      setSuggesting(false);
    }
  }

  function updateField<K extends keyof ScreeningCriteria>(
    key: K,
    val: ScreeningCriteria[K]
  ) {
    onChange({ ...criteria, [key]: val });
  }

  function updateWeight(
    key: keyof ScreeningCriteria["weights"],
    val: number
  ) {
    onChange({
      ...criteria,
      weights: { ...criteria.weights, [key]: val },
    });
  }

  function addCustomRule() {
    const nextRule: CustomRule = {
      label: "Syarat Jawaban HRD",
      field: "informasi_tambahan",
      mode: "any",
      keywords: [],
      weight: 15,
    };
    onChange({
      ...criteria,
      custom_rules: [...criteria.custom_rules, nextRule],
    });
  }

  return (
    <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-white">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="h-7 w-7 rounded-lg bg-zinc-100 border border-zinc-200 text-zinc-700 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-zinc-900">
                Syarat Penilaian Tim
              </span>
              {showWeights && (
                <span className="font-mono-num text-[11px] font-medium text-zinc-600">
                  {activeMaxPoints} poin
                </span>
              )}
              {saveStatus === "saving" && (
                <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 font-medium">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>Menyimpan…</span>
                </span>
              )}
              {saveStatus === "saved" && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                  <Check className="h-3 w-3" />
                  <span>Tersimpan otomatis</span>
                </span>
              )}
              {saveStatus === "error" && (
                <button
                  type="button"
                  onClick={onRetrySave}
                  className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:text-rose-700 font-medium cursor-pointer"
                >
                  <AlertCircle className="h-3 w-3" />
                  <span>Gagal menyimpan · Coba lagi</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-zinc-500">
              Menentukan skor persentase kecocokan dan tersimpan otomatis untuk seluruh tim HR.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onClose ? (
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              <span>Tutup</span>
            </Button>
          ) : null}
        </div>
      </div>

      <div className="border-t border-zinc-200 bg-zinc-50/70 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap rounded-lg bg-zinc-200/70 p-1 gap-1">
            {(
              [
                ["basic", "1. Syarat Dasar"],
                ["keywords", "2. Kata Kunci"],
                ["custom", "3. Kualitas & Kustom"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                  tab === key
                    ? "bg-white text-zinc-900 shadow-2xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant={showWeights ? "primary" : "secondary"}
              size="sm"
              onClick={() => setShowWeights((v) => !v)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>
                {showWeights ? "Sembunyikan Bobot" : "Atur Bobot Poin"}
              </span>
            </Button>
            {confirmResetOpen ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px]">
                <span className="font-medium text-rose-800">
                  Kosongkan semua syarat?
                </span>
                <Button
                  variant="destructive"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => {
                    onChange(mergeCriteria(DEFAULT_CRITERIA));
                    setConfirmResetOpen(false);
                    onNotify?.("Semua syarat dikosongkan.", "info");
                  }}
                >
                  Ya, Reset
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => setConfirmResetOpen(false)}
                >
                  Batal
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmResetOpen(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Kosong</span>
              </Button>
            )}
          </div>
        </div>

          {!showWeights && (
            <p className="text-[11px] text-zinc-500">
              Isi syarat yang dibutuhkan saja. Aktifkan pil Wajib bila suatu
              syarat bersifat mutlak untuk kandidat.
            </p>
          )}

          <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-48">
                <Select
                  compact
                  aria-label="Pilih preset syarat"
                  value={selectedPresetId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedPresetId(nextId);
                    const found = presets.find((p) => p.id === nextId);
                    if (found) {
                      onChange(mergeCriteria(found.criteria));
                      onNotify?.(
                        `Template syarat "${found.name}" diterapkan.`,
                        "info"
                      );
                    }
                  }}
                >
                  <option value="">Pilih Template Syarat...</option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </div>
              {selectedPresetId ? (
                confirmDeletePresetOpen ? (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px]">
                    <span className="font-medium text-rose-800">
                      Hapus template ini?
                    </span>
                    <Button
                      variant="destructive"
                      size="sm"
                      className="h-7 px-2 text-[11px]"
                      loading={deletingPreset}
                      onClick={() => void handleDeletePreset()}
                    >
                      Hapus
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => setConfirmDeletePresetOpen(false)}
                    >
                      Batal
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={deletingPreset}
                    aria-label="Hapus template terpilih"
                    title="Hapus template terpilih"
                    onClick={() => setConfirmDeletePresetOpen(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                  </Button>
                )
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSavePresetOpen((v) => !v)}
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>Simpan Template</span>
              </Button>
              {jobId ? (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={suggesting}
                  title={
                    hasJobDescription
                      ? "Isi syarat otomatis dari judul, lokasi, dan deskripsi lowongan"
                      : "Isi syarat otomatis dari judul dan lokasi lowongan"
                  }
                  onClick={() => void handleAutoSuggest()}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Isi Otomatis</span>
                </Button>
              ) : null}
            </div>

            {savePresetOpen && (
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <Input
                  compact
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Nama template, mis. Finance Cabang"
                  className="sm:w-52"
                />
                <Button
                  variant="primary"
                  size="sm"
                  loading={savingPreset}
                  onClick={() => void handleSavePreset()}
                >
                  Simpan
                </Button>
              </div>
            )}
          </div>

          {tab === "basic" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-xs font-semibold text-zinc-700">
                    Pendidikan Minimal
                  </label>
                  <div className="flex items-center gap-1">
                    {renderRequiredToggle("edu")}
                    {showWeights && (
                      <span className="text-[10px] text-zinc-700 bg-zinc-100 px-1.5 py-0.5 rounded">
                        Ikut Bobot Jurusan
                      </span>
                    )}
                  </div>
                </div>
                <Select
                  compact
                  value={criteria.min_education_level}
                  onChange={(e) =>
                    updateField("min_education_level", e.target.value)
                  }
                >
                  <option value="Semua">Semua Pendidikan</option>
                  <option value="SMA">Min. SMA / SMK</option>
                  <option value="D3">Min. D3</option>
                  <option value="S1">Min. S1 / D4</option>
                  <option value="S2">Min. S2</option>
                </Select>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-xs font-semibold text-zinc-700">
                    Min. Pengalaman (Thn)
                  </label>
                  <div className="flex items-center gap-1">
                    {renderRequiredToggle("exp_years")}
                    {showWeights && (
                      <WeightInput
                        value={criteria.weights.exp_years}
                        onChange={(v) => updateWeight("exp_years", v)}
                      />
                    )}
                  </div>
                </div>
                <Input
                  compact
                  type="number"
                  step="0.5"
                  min={0}
                  value={criteria.min_exp_years}
                  onChange={(e) =>
                    updateField("min_exp_years", Number(e.target.value) || 0)
                  }
                />
                <p className="text-[10px] text-zinc-400">
                  0.5 = 6 bulan, 0 = tidak dibatasi
                </p>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-xs font-semibold text-zinc-700">
                    Gaji Maksimal (Rp)
                  </label>
                  <div className="flex items-center gap-1">
                    {renderRequiredToggle("salary")}
                    {showWeights && (
                      <WeightInput
                        value={criteria.weights.salary}
                        onChange={(v) => updateWeight("salary", v)}
                      />
                    )}
                  </div>
                </div>
                <Input
                  compact
                  type="number"
                  step="100000"
                  min={0}
                  value={criteria.max_salary_rp}
                  onChange={(e) =>
                    updateField("max_salary_rp", Number(e.target.value) || 0)
                  }
                  placeholder="Misal: 4500000"
                />
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-xs font-semibold text-zinc-700">
                    Rentang Usia (Min &amp; Maks)
                  </label>
                  <div className="flex items-center gap-1">
                    {renderRequiredToggle("age")}
                    {showWeights && (
                      <WeightInput
                        value={criteria.weights.age}
                        onChange={(v) => updateWeight("age", v)}
                      />
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Input
                    compact
                    type="number"
                    min={0}
                    placeholder="Min"
                    value={criteria.min_age}
                    onChange={(e) =>
                      updateField("min_age", Number(e.target.value) || 0)
                    }
                  />
                  <span className="text-zinc-400 text-xs">s.d.</span>
                  <Input
                    compact
                    type="number"
                    min={0}
                    placeholder="Maks"
                    value={criteria.max_age}
                    onChange={(e) =>
                      updateField("max_age", Number(e.target.value) || 0)
                    }
                  />
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-xs font-semibold text-zinc-700">
                    Gender
                  </label>
                  <div className="flex items-center gap-1">
                    {renderRequiredToggle("gender")}
                    {showWeights && (
                      <WeightInput
                        value={criteria.weights.gender}
                        onChange={(v) => updateWeight("gender", v)}
                      />
                    )}
                  </div>
                </div>
                <Select
                  compact
                  value={criteria.gender}
                  onChange={(e) => updateField("gender", e.target.value)}
                >
                  <option value="Semua">Semua Gender</option>
                  <option value="Perempuan">Perempuan</option>
                  <option value="Laki-laki">Laki-laki</option>
                </Select>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700">
                    Jarak Maks (km)
                  </label>
                  {showWeights && (
                    <span className="text-[10px] text-zinc-700 bg-zinc-100 px-1.5 py-0.5 rounded">
                      Ikut Bobot Kota
                    </span>
                  )}
                </div>
                <Input
                  compact
                  type="number"
                  min={0}
                  value={criteria.max_distance_km}
                  onChange={(e) =>
                    updateField("max_distance_km", Number(e.target.value) || 0)
                  }
                />
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700">
                    Tipe Pengalaman
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.exp_type}
                      onChange={(v) => updateWeight("exp_type", v)}
                    />
                  )}
                </div>
                <Select
                  compact
                  value={criteria.exp_type}
                  onChange={(e) =>
                    updateField(
                      "exp_type",
                      e.target.value as ScreeningCriteria["exp_type"]
                    )
                  }
                >
                  <option value="Semua">Semua (Fulltime &amp; Magang)</option>
                  <option value="Fulltime">Wajib Fulltime (Nonmagang)</option>
                  <option value="Intern">Magang / Intern / Fresh Grad</option>
                </Select>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700">
                    Status Kerja Saat Ini
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.work_status}
                      onChange={(v) => updateWeight("work_status", v)}
                    />
                  )}
                </div>
                <Select
                  compact
                  value={criteria.work_status}
                  onChange={(e) =>
                    updateField(
                      "work_status",
                      e.target.value as ScreeningCriteria["work_status"]
                    )
                  }
                >
                  <option value="Semua">Semua (Bebas)</option>
                  <option value="SiapKerja">Siap Kerja Segera</option>
                  <option value="MasihBekerja">Masih Aktif Bekerja</option>
                </Select>
              </div>
            </div>
          )}

          {tab === "keywords" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-xs font-semibold text-zinc-800">
                    1. Jurusan Pendidikan
                  </label>
                  <div className="flex items-center gap-1">
                    {renderRequiredToggle("edu")}
                    {showWeights && (
                      <WeightInput
                        value={criteria.weights.edu}
                        onChange={(v) => updateWeight("edu", v)}
                      />
                    )}
                  </div>
                </div>
                <TagInput
                  values={criteria.edu_keywords}
                  onChange={(v) => updateField("edu_keywords", v)}
                  placeholder="Akuntansi, Finance, Manajemen (Enter)"
                />
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-xs font-semibold text-zinc-800">
                    2. Kota / Lokasi
                  </label>
                  <div className="flex items-center gap-1">
                    {renderRequiredToggle("location")}
                    {showWeights && (
                      <WeightInput
                        value={criteria.weights.location}
                        onChange={(v) => updateWeight("location", v)}
                      />
                    )}
                  </div>
                </div>
                <TagInput
                  values={criteria.location_keywords}
                  onChange={(v) => updateField("location_keywords", v)}
                  placeholder="Makassar, Gowa (Enter)"
                />
                <Select
                  compact
                  value={criteria.location_mode}
                  onChange={(e) =>
                    updateField(
                      "location_mode",
                      e.target.value as "both" | "domicile"
                    )
                  }
                >
                  <option value="both">
                    Cocok di Domisili ATAU Preferensi Lokasi Kerja
                  </option>
                  <option value="domicile">Hanya Domisili Saat Ini Saja</option>
                </Select>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-xs font-semibold text-zinc-800">
                    3. Skill / Software (pakai &quot;/&quot; jika boleh salah
                    satu)
                  </label>
                  <div className="flex items-center gap-1">
                    {renderRequiredToggle("skill")}
                    {showWeights && (
                      <WeightInput
                        value={criteria.weights.skill}
                        onChange={(v) => updateWeight("skill", v)}
                      />
                    )}
                  </div>
                </div>
                <TagInput
                  values={criteria.skill_keywords}
                  onChange={(v) => updateField("skill_keywords", v)}
                  placeholder="Excel / Google Sheets, Accurate (Enter)"
                />
                <Select
                  compact
                  value={criteria.skill_mode}
                  onChange={(e) =>
                    updateField("skill_mode", e.target.value as "all" | "any")
                  }
                >
                  <option value="all">Wajib punya semua skill</option>
                  <option value="any">Cukup punya salah satu skill</option>
                </Select>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-xs font-semibold text-zinc-800">
                    4. Pengalaman / Jabatan (abaikan nama PT)
                  </label>
                  <div className="flex items-center gap-1">
                    {renderRequiredToggle("work")}
                    {showWeights && (
                      <WeightInput
                        value={criteria.weights.work}
                        onChange={(v) => updateWeight("work", v)}
                      />
                    )}
                  </div>
                </div>
                <TagInput
                  values={criteria.work_keywords}
                  onChange={(v) => updateField("work_keywords", v)}
                  placeholder="Akuntan, Accounting, Finance, Pajak (Enter)"
                />
                <Select
                  compact
                  value={criteria.work_mode}
                  onChange={(e) =>
                    updateField("work_mode", e.target.value as "any" | "all")
                  }
                >
                  <option value="any">Minimal Ada Salah Satu Kata</option>
                  <option value="all">Wajib Ada Semua Kata</option>
                </Select>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2 md:col-span-2">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-xs font-semibold text-zinc-800">
                    5. Sertifikat / Pelatihan
                  </label>
                  <div className="flex items-center gap-1">
                    {renderRequiredToggle("cert")}
                    {showWeights && (
                      <WeightInput
                        value={criteria.weights.cert}
                        onChange={(v) => updateWeight("cert", v)}
                      />
                    )}
                  </div>
                </div>
                <TagInput
                  values={criteria.cert_keywords}
                  onChange={(v) => updateField("cert_keywords", v)}
                  placeholder="Brevet, Accurate (Enter)"
                />
              </div>
            </div>
          )}

          {tab === "custom" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-800">
                    Kriteria Tambahan Kustom (Cek Bagian Profil CV)
                  </span>
                  <Button variant="secondary" size="sm" onClick={addCustomRule}>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Syarat Baru</span>
                  </Button>
                </div>

                {criteria.custom_rules.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Belum ada syarat tambahan kustom.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {criteria.custom_rules.map((rule, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start rounded-lg border border-zinc-200 bg-white p-2.5"
                      >
                        <div className="md:col-span-3">
                          <Input
                            compact
                            aria-label="Label syarat kustom"
                            value={rule.label}
                            placeholder="Label syarat"
                            onChange={(e) => {
                              const next = [...criteria.custom_rules];
                              next[idx] = { ...rule, label: e.target.value };
                              updateField("custom_rules", next);
                            }}
                          />
                        </div>
                        <div className="md:col-span-2">
                          <Select
                            compact
                            aria-label="Bagian profil yang diperiksa"
                            value={rule.field}
                            onChange={(e) => {
                              const next = [...criteria.custom_rules];
                              next[idx] = {
                                ...rule,
                                field: e.target.value as CustomRule["field"],
                              };
                              updateField("custom_rules", next);
                            }}
                          >
                            <option value="all">Semua Bagian Profil</option>
                            <option value="pengalaman_kerja">
                              Pengalaman Kerja
                            </option>
                            <option value="pendidikan">Pendidikan</option>
                            <option value="skill_kriteria">Skill</option>
                            <option value="sertifikat">Sertifikat</option>
                            <option value="informasi_tambahan">
                              Jawaban HRD (Khusus Glints)
                            </option>
                          </Select>
                        </div>
                        <div className="md:col-span-2">
                          <Select
                            compact
                            aria-label="Aturan kecocokan kata"
                            value={rule.mode}
                            onChange={(e) => {
                              const next = [...criteria.custom_rules];
                              next[idx] = {
                                ...rule,
                                mode: e.target.value as CustomRule["mode"],
                              };
                              updateField("custom_rules", next);
                            }}
                          >
                            <option value="any">Salah Satu Kata</option>
                            <option value="all">Wajib Semua Kata</option>
                            <option value="not">Dilarang Ada Kata</option>
                          </Select>
                        </div>
                        <div className="md:col-span-4">
                          <TagInput
                            values={rule.keywords}
                            onChange={(keywords) => {
                              const next = [...criteria.custom_rules];
                              next[idx] = { ...rule, keywords };
                              updateField("custom_rules", next);
                            }}
                            placeholder="Ketik kata kunci lalu Enter atau koma…"
                          />
                        </div>
                        <div className="md:col-span-1 flex items-center justify-end gap-1.5">
                          {showWeights && (
                            <WeightInput
                              value={rule.weight ?? 15}
                              onChange={(weight) => {
                                const next = [...criteria.custom_rules];
                                next[idx] = { ...rule, weight };
                                updateField("custom_rules", next);
                              }}
                            />
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Hapus syarat"
                            onClick={() =>
                              updateField(
                                "custom_rules",
                                criteria.custom_rules.filter((_, i) => i !== idx)
                              )
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                          </Button>
                        </div>
                        {rule.field === "informasi_tambahan" ? (
                          <div className="md:col-span-12 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-amber-800">
                            <span>
                              Pelamar lewat Link &amp; QR Drop CV tidak mengisi
                              Jawaban HRD. Ubah target ke Semua Bagian Profil
                              agar CV mereka tetap terbaca.
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...criteria.custom_rules];
                                next[idx] = { ...rule, field: "all" };
                                updateField("custom_rules", next);
                              }}
                              className="shrink-0 self-start sm:self-auto rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                            >
                              Ubah ke Semua Bagian
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <details
                open={advancedGlintsOpen}
                onToggle={(e) => setAdvancedGlintsOpen(e.currentTarget.open)}
                className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-xs"
              >
                <summary className="cursor-pointer font-medium text-zinc-700 select-none">
                  Opsi Tambahan Khusus Ekstensi Glints (Opsional)
                </summary>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 mt-2.5 border-t border-zinc-200">
                  <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-zinc-700">
                        Keaktifan Pelamar
                      </label>
                      {showWeights && (
                        <WeightInput
                          value={criteria.weights.active}
                          onChange={(v) => updateWeight("active", v)}
                        />
                      )}
                    </div>
                    <Select
                      compact
                      value={criteria.active_status}
                      onChange={(e) =>
                        updateField(
                          "active_status",
                          e.target.value as ScreeningCriteria["active_status"]
                        )
                      }
                    >
                      <option value="Semua">Semua Status Aktif</option>
                      <option value="1">Aktif Hari Ini / Baru Saja</option>
                      <option value="3">Aktif ≤ 3 Hari Terakhir</option>
                    </Select>
                  </div>

                  <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                    <label className="text-xs font-semibold text-zinc-700 block">
                      Filter Kualitas &amp; Kejujuran Jawaban HRD
                    </label>
                    <Select
                      compact
                      value={criteria.quality_filter}
                      onChange={(e) =>
                        updateField(
                          "quality_filter",
                          e.target.value as ScreeningCriteria["quality_filter"]
                        )
                      }
                    >
                      <option value="Semua">
                        Semua (Tampilkan Indikator Saja)
                      </option>
                      <option value="ExpBidang1Thn">
                        Wajib ≥ 1 Thn di Bidang Ini (Jawaban HRD)
                      </option>
                      <option value="DetailedOnly">
                        Wajib Punya Deskripsi Kerja Lengkap / Sertifikat
                      </option>
                    </Select>
                  </div>
                </div>
              </details>
            </div>
          )}
      </div>
    </section>
  );
}
