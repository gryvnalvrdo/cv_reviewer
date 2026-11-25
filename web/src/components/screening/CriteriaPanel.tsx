"use client";

import * as React from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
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
  ScreeningCriteria,
  ScreeningPreset,
} from "@/lib/types";

type CriteriaTab = "basic" | "keywords" | "custom" | "presets";

export function CriteriaPanel({
  criteria,
  onChange,
  activeMaxPoints,
  presets,
  saveStatus = "idle",
  onRetrySave,
  onSavePreset,
  totalCandidates = 0,
  matchedCount = 0,
  strictCount = 0,
  defaultOpen = false,
}: {
  criteria: ScreeningCriteria;
  onChange: (next: ScreeningCriteria) => void;
  activeMaxPoints: number;
  presets: ScreeningPreset[];
  saveStatus?: "idle" | "saving" | "saved" | "error";
  onRetrySave?: () => void;
  onSavePreset: (name: string) => Promise<void>;
  totalCandidates?: number;
  matchedCount?: number;
  strictCount?: number;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const [tab, setTab] = React.useState<CriteriaTab>("basic");
  const [showWeights, setShowWeights] = React.useState(false);
  const [presetName, setPresetName] = React.useState("");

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

  const compactChips: string[] = [];
  if (criteria.min_education_level !== "Semua") {
    compactChips.push(`Min. ${criteria.min_education_level}`);
  }
  if (criteria.location_keywords.length > 0) {
    compactChips.push(
      criteria.location_keywords.length === 1
        ? criteria.location_keywords[0]
        : `${criteria.location_keywords.length} Lokasi`
    );
  }
  if (criteria.skill_keywords.length > 0) {
    compactChips.push(`${criteria.skill_keywords.length} Skill`);
  }
  if (criteria.edu_keywords.length > 0) {
    compactChips.push(`${criteria.edu_keywords.length} Jurusan`);
  }
  if (criteria.work_keywords.length > 0) {
    compactChips.push(`${criteria.work_keywords.length} Jabatan`);
  }
  if (criteria.min_exp_years > 0) {
    compactChips.push(`Min. ${criteria.min_exp_years} thn`);
  }
  if (criteria.max_salary_rp > 0) {
    compactChips.push(
      `Gaji <= Rp ${(criteria.max_salary_rp / 1e6).toFixed(1)} Jt`
    );
  }
  if (criteria.top_n > 0) {
    compactChips.push(`Top ${criteria.top_n}`);
  }

  const shownChips = compactChips.slice(0, 3);
  const hiddenCount = Math.max(0, compactChips.length - 3);

  return (
    <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-white">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex flex-wrap items-center gap-2 text-left cursor-pointer min-w-0"
        >
          <span className="h-7 w-7 rounded-lg bg-zinc-100 border border-zinc-200 text-zinc-700 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          </span>
          <span className="text-xs font-semibold text-zinc-900">
            Syarat Lowongan
          </span>
          <span className="font-mono-num text-[11px] font-medium text-zinc-500">
            {activeMaxPoints} poin
          </span>
          {activeMaxPoints > 0 && (
            <span className="hidden md:inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-mono-num text-[11px] font-medium text-emerald-700">
              {matchedCount} lolos ≥ 70% · {strictCount} cocok 100% dari{" "}
              {totalCandidates}
            </span>
          )}
          {!open && (
            <div className="hidden sm:flex items-center gap-1.5 ml-1">
              {shownChips.length > 0 ? (
                <>
                  {shownChips.map((ch) => (
                    <span
                      key={ch}
                      className="text-[11px] rounded-md bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-zinc-700 whitespace-nowrap"
                    >
                      {ch}
                    </span>
                  ))}
                  {hiddenCount > 0 && (
                    <span className="text-[11px] text-zinc-500 px-1 whitespace-nowrap">
                      +{hiddenCount} lainnya
                    </span>
                  )}
                </>
              ) : (
                <span className="text-[11px] text-zinc-400">
                  Belum ada syarat aktif
                </span>
              )}
            </div>
          )}
        </button>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {saveStatus === "saving" && (
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 font-medium">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>Menyimpan...</span>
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

          <div className="w-44">
            <Select
              compact
              aria-label="Muat preset lowongan"
              defaultValue=""
              onChange={(e) => {
                const p = presets.find((x) => x.id === e.target.value);
                if (p) onChange(mergeCriteria(p.criteria));
              }}
            >
              <option value="" disabled>
                Muat Preset...
              </option>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setOpen((v) => !v)}
          >
            <span>{open ? "Tutup Kriteria" : "Atur Kriteria"}</span>
            {open ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-zinc-200 bg-zinc-50/70 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap rounded-lg bg-zinc-200/70 p-1 gap-1">
              {(
                [
                  ["basic", "1. Syarat Dasar"],
                  ["keywords", "2. Kata Kunci"],
                  ["custom", "3. Kualitas & Kustom"],
                  ["presets", "4. Top N & Preset"],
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
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onChange(mergeCriteria(DEFAULT_CRITERIA))}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Kosong</span>
              </Button>
            </div>
          </div>

          {!showWeights && (
            <p className="text-[11px] text-zinc-500">
              Isi syarat yang dibutuhkan saja. Sistem otomatis menghitung skor
              kecocokan dengan bobot standar HR.
            </p>
          )}

          {tab === "basic" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700">
                    Pendidikan Minimal
                  </label>
                  {showWeights && (
                    <span className="text-[10px] text-zinc-700 bg-zinc-100 px-1.5 py-0.5 rounded">
                      Ikut Bobot Jurusan
                    </span>
                  )}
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700">
                    Min. Pengalaman (Thn)
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.exp_years}
                      onChange={(v) => updateWeight("exp_years", v)}
                    />
                  )}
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700">
                    Gaji Maksimal (Rp)
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.salary}
                      onChange={(v) => updateWeight("salary", v)}
                    />
                  )}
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700">
                    Rentang Usia (Min &amp; Maks)
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.age}
                      onChange={(v) => updateWeight("age", v)}
                    />
                  )}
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-700">
                    Gender
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.gender}
                      onChange={(v) => updateWeight("gender", v)}
                    />
                  )}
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-800">
                    1. Jurusan Pendidikan
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.edu}
                      onChange={(v) => updateWeight("edu", v)}
                    />
                  )}
                </div>
                <TagInput
                  values={criteria.edu_keywords}
                  onChange={(v) => updateField("edu_keywords", v)}
                  placeholder="Akuntansi, Finance, Manajemen (Enter)"
                />
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-800">
                    2. Kota / Lokasi
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.location}
                      onChange={(v) => updateWeight("location", v)}
                    />
                  )}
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-800">
                    3. Skill / Software (dukung &quot;/&quot; untuk OR)
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.skill}
                      onChange={(v) => updateWeight("skill", v)}
                    />
                  )}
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
                  <option value="all">AND (Wajib Ada Semua Skill)</option>
                  <option value="any">OR (Cukup Ada Salah Satu)</option>
                </Select>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-800">
                    4. Pengalaman / Jabatan (abaikan nama PT)
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.work}
                      onChange={(v) => updateWeight("work", v)}
                    />
                  )}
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-800">
                    5. Sertifikat / Pelatihan
                  </label>
                  {showWeights && (
                    <WeightInput
                      value={criteria.weights.cert}
                      onChange={(v) => updateWeight("cert", v)}
                    />
                  )}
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-800">
                    Kriteria Tambahan Kustom (Cek Jawaban HRD / Bagian Profil)
                  </span>
                  <Button variant="secondary" size="sm" onClick={addCustomRule}>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah Syarat Baru</span>
                  </Button>
                </div>

                {criteria.custom_rules.length === 0 ? (
                  <p className="text-xs text-zinc-400 italic">
                    Belum ada syarat tambahan kustom.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {criteria.custom_rules.map((rule, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-lg border border-zinc-200 bg-white p-2.5"
                      >
                        <div className="md:col-span-3">
                          <Input
                            compact
                            value={rule.label}
                            placeholder="Label syarat"
                            onChange={(e) => {
                              const next = [...criteria.custom_rules];
                              next[idx] = { ...rule, label: e.target.value };
                              updateField("custom_rules", next);
                            }}
                          />
                        </div>
                        <div className="md:col-span-3">
                          <Select
                            compact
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
                            <option value="informasi_tambahan">
                              Jawaban Pertanyaan HRD
                            </option>
                            <option value="all">Semua Bagian Profil</option>
                            <option value="pengalaman_kerja">
                              Pengalaman Kerja
                            </option>
                            <option value="pendidikan">Pendidikan</option>
                            <option value="skill_kriteria">Skill</option>
                            <option value="sertifikat">Sertifikat</option>
                          </Select>
                        </div>
                        <div className="md:col-span-2">
                          <Select
                            compact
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
                        <div className="md:col-span-3">
                          <Input
                            compact
                            value={rule.keywords.join(", ")}
                            placeholder="Accurate, Zahir"
                            onChange={(e) => {
                              const next = [...criteria.custom_rules];
                              next[idx] = {
                                ...rule,
                                keywords: e.target.value
                                  .split(",")
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              };
                              updateField("custom_rules", next);
                            }}
                          />
                        </div>
                        <div className="md:col-span-1 flex justify-end">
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
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "presets" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-zinc-800">
                  Batas Tampilan Kandidat Terbaik (Top N)
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[10, 20, 50, 0].map((n) => (
                    <Button
                      key={n}
                      variant={criteria.top_n === n ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => updateField("top_n", n)}
                    >
                      {n === 0 ? "Semua" : `Top ${n}`}
                    </Button>
                  ))}
                  <div className="w-20 ml-2">
                    <Input
                      compact
                      type="number"
                      min={0}
                      value={criteria.top_n}
                      onChange={(e) =>
                        updateField("top_n", Number(e.target.value) || 0)
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-zinc-800">
                  Simpan Kriteria Saat Ini Sebagai Preset Global
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    compact
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Contoh: Lowongan Admin Gudang"
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={async () => {
                      if (!presetName.trim()) return;
                      await onSavePreset(presetName.trim());
                      setPresetName("");
                    }}
                  >
                    Simpan Preset
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
