"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Ban,
  Bookmark,
  Briefcase,
  FileText,
  History,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  Repeat,
  Search,
  Star,
  Users,
} from "lucide-react";
import { PlatformBadge, StagePill } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { Skeleton } from "@/components/ui/Skeleton";
import { isExternalJobPortal } from "@/lib/constants";
import {
  getVisibleTalentTags,
  isCandidateBlacklisted,
} from "@/lib/blacklist";
import { extractCleanEducation } from "@/lib/format";
import { normalizePhone } from "@/lib/normalize";
import type {
  CandidateRecord,
  CandidateStage,
  JobRecord,
  PlatformSource,
} from "@/lib/types";

const PAGE_SIZE = 25;

type QuickView = "all" | "shortlisted" | "repeat" | "talent_pool" | "blacklist";

interface PersonApplicationRow {
  id: string;
  job_id: string;
  job_title: string;
  job_slug: string;
  job_status: string;
  stage: CandidateStage;
  source_platform: PlatformSource;
  secondary_sources?: string[];
  tanggal_melamar: string;
  whatsapp_invited_at?: string | null;
  applied_at: string;
  shortlisted: boolean;
}

interface PersonNoteRow {
  id: string;
  candidate_id: string;
  note: string;
  created_at: string;
  job_title: string;
  job_slug: string;
  author?: { full_name: string; role: string } | null;
}

interface PersonScorecardRow {
  id: string;
  candidate_id: string;
  communication: number;
  technical: number;
  attitude: number;
  culture_fit: number;
  recommendation: "hire" | "hold" | "no";
  notes: string;
  created_at: string;
  job_title: string;
  reviewer?: { full_name: string; role: string } | null;
}

export function GlobalCandidatesClient({
  candidates,
  jobs,
  initialStage = "all",
  initialOnlyShortlisted = false,
  initialOnlyTalentPool = false,
}: {
  candidates: CandidateRecord[];
  jobs: Pick<JobRecord, "id" | "slug" | "title">[];
  initialStage?: string;
  initialOnlyShortlisted?: boolean;
  initialOnlyTalentPool?: boolean;
}) {
  const [query, setQuery] = React.useState("");
  const [jobFilter, setJobFilter] = React.useState("all");
  const [platformFilter, setPlatformFilter] = React.useState("all");
  const [stageFilter, setStageFilter] = React.useState(initialStage);
  const [quickView, setQuickView] = React.useState<QuickView>(() =>
    initialOnlyShortlisted
      ? "shortlisted"
      : initialOnlyTalentPool
        ? "talent_pool"
        : "all"
  );
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    setStageFilter(initialStage);
    setQuickView(
      initialOnlyShortlisted
        ? "shortlisted"
        : initialOnlyTalentPool
          ? "talent_pool"
          : "all"
    );
  }, [initialStage, initialOnlyShortlisted, initialOnlyTalentPool]);

  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  const hasExternalPortal = React.useMemo(
    () => candidates.some((c) => isExternalJobPortal(c.source_platform)),
    [candidates]
  );

  const [selectedPerson, setSelectedPerson] =
    React.useState<CandidateRecord | null>(null);
  const [personLoading, setPersonLoading] = React.useState(false);
  const [personApps, setPersonApps] = React.useState<PersonApplicationRow[]>([]);
  const [personNotes, setPersonNotes] = React.useState<PersonNoteRow[]>([]);
  const [personScorecards, setPersonScorecards] = React.useState<
    PersonScorecardRow[]
  >([]);

  const jobById = React.useMemo(
    () => new Map(jobs.map((j) => [j.id, j])),
    [jobs]
  );

  const countByHash = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const c of candidates) {
      if (!c.dedup_hash) continue;
      map.set(c.dedup_hash, (map.get(c.dedup_hash) || 0) + 1);
    }
    return map;
  }, [candidates]);

  const shortlistedCount = React.useMemo(
    () =>
      candidates.filter((c) => c.shortlisted || c.stage === "shortlisted")
        .length,
    [candidates]
  );

  const repeatPersonCount = React.useMemo(() => {
    let total = 0;
    for (const count of countByHash.values()) {
      if (count > 1) total++;
    }
    return total;
  }, [countByHash]);

  const talentPoolCount = React.useMemo(
    () => candidates.filter((c) => Boolean(c.talent_pool)).length,
    [candidates]
  );

  const blacklistCount = React.useMemo(
    () => candidates.filter((c) => isCandidateBlacklisted(c.talent_tags)).length,
    [candidates]
  );

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");
      if (e.key === "/" && !inInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function openPersonTimeline(cand: CandidateRecord) {
    setSelectedPerson(cand);
    setPersonLoading(true);
    setPersonApps([]);
    setPersonNotes([]);
    setPersonScorecards([]);

    const qs = cand.dedup_hash
      ? `hash=${encodeURIComponent(cand.dedup_hash)}`
      : `id=${encodeURIComponent(cand.id)}`;
    fetch(`/api/candidates/person?${qs}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setPersonApps(d.applications || []);
          setPersonNotes(d.notes || []);
          setPersonScorecards(d.scorecards || []);
        }
      })
      .catch(() => {})
      .finally(() => setPersonLoading(false));
  }

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return candidates.filter((c) => {
      if (
        quickView === "shortlisted" &&
        !c.shortlisted &&
        c.stage !== "shortlisted"
      ) {
        return false;
      }
      if (quickView === "talent_pool" && !c.talent_pool) return false;
      if (quickView === "blacklist" && !isCandidateBlacklisted(c.talent_tags)) {
        return false;
      }
      if (
        quickView === "repeat" &&
        (countByHash.get(c.dedup_hash || "") || 0) <= 1
      ) {
        return false;
      }
      if (jobFilter !== "all" && c.job_id !== jobFilter) return false;
      if (
        platformFilter !== "all" &&
        c.source_platform !== platformFilter &&
        !(c.secondary_sources || []).includes(platformFilter)
      ) {
        return false;
      }
      if (stageFilter !== "all" && c.stage !== stageFilter) return false;
      if (!q) return true;
      const jobTitle = jobById.get(c.job_id)?.title || "";
      const hay = [
        c.nama,
        c.lokasi,
        c.pendidikan,
        c.tabel_pendidikan,
        c.skill_kriteria,
        c.email,
        c.phone,
        jobTitle,
        ...(c.talent_tags || []),
      ]
        .join(" ")
        .toLowerCase();
      const tokens = q.split(/\s+/).filter(Boolean);
      return tokens.every((t) => hay.includes(t));
    });
  }, [
    candidates,
    query,
    jobFilter,
    platformFilter,
    stageFilter,
    quickView,
    countByHash,
    jobById,
  ]);

  React.useEffect(() => {
    setPage(1);
  }, [query, jobFilter, platformFilter, stageFilter, quickView]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = React.useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const selectedWaPhone = selectedPerson
    ? normalizePhone(selectedPerson.phone || "")
    : "";

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-[22px] leading-7 font-bold text-zinc-900 tracking-tight">
            Semua Pelamar &amp; Talent Pool
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Cari pelamar lintas lowongan, pantau pelamar berulang, dan buka
            riwayat timeline lengkap tiap individu.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 rounded-xl bg-zinc-200/70 p-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              setQuickView("all");
              setStageFilter("all");
            }}
            className={`whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              quickView === "all"
                ? "bg-white text-zinc-900 shadow-2xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <span>Semua ({candidates.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setQuickView((v) =>
                v === "shortlisted" ? "all" : "shortlisted"
              );
              setStageFilter("all");
            }}
            className={`whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              quickView === "shortlisted"
                ? "bg-amber-50 text-amber-900 border border-amber-200 shadow-2xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Star
              className={`h-3.5 w-3.5 shrink-0 ${
                quickView === "shortlisted"
                  ? "text-amber-500 fill-amber-400"
                  : ""
              }`}
            />
            <span>Shortlist ({shortlistedCount})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setQuickView((v) => (v === "repeat" ? "all" : "repeat"));
              setStageFilter("all");
            }}
            className={`whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              quickView === "repeat"
                ? "bg-zinc-900 text-white shadow-2xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Repeat className="h-3.5 w-3.5 shrink-0" />
            <span>Berulang ({repeatPersonCount})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setQuickView((v) =>
                v === "talent_pool" ? "all" : "talent_pool"
              );
              setStageFilter("all");
            }}
            className={`whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              quickView === "talent_pool"
                ? "bg-zinc-900 text-white shadow-2xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5 shrink-0" />
            <span>Talent Pool ({talentPoolCount})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setQuickView((v) => (v === "blacklist" ? "all" : "blacklist"));
              setStageFilter("all");
            }}
            className={`whitespace-nowrap inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              quickView === "blacklist"
                ? "bg-rose-700 text-white shadow-2xs"
                : "text-zinc-600 hover:text-rose-700"
            }`}
          >
            <Ban className="h-3.5 w-3.5 shrink-0" />
            <span>Blacklist ({blacklistCount})</span>
          </button>
        </div>
      </div>

      {(quickView === "shortlisted" ||
        quickView === "talent_pool" ||
        quickView === "blacklist") && (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs text-zinc-600">
          {quickView === "shortlisted"
            ? "Shortlist berisi kandidat unggulan yang sedang dipertimbangkan pada lowongan masing-masing."
            : quickView === "blacklist"
              ? "Daftar kandidat yang ditandai jangan dipanggil ulang lintas seluruh lowongan."
              : "Talent Pool adalah bank kandidat cadangan yang berpotensi untuk lowongan lain di masa depan."}
        </div>
      )}

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          hasExternalPortal ? "lg:grid-cols-4" : "lg:grid-cols-3"
        } gap-2.5 bg-white p-3.5 rounded-xl border border-zinc-200`}
      >
        <Select
          value={jobFilter}
          onChange={(e) => setJobFilter(e.target.value)}
        >
          <option value="all">Semua Lowongan</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </Select>
        {hasExternalPortal ? (
          <Select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
          >
            <option value="all">Semua Sumber</option>
            <option value="glints">Glints</option>
            <option value="jobstreet">JobStreet</option>
            <option value="apply_link">Drop CV</option>
            <option value="manual_upload">Upload CV</option>
          </Select>
        ) : null}
        <Select
          value={stageFilter}
          onChange={(e) => {
            const val = e.target.value;
            setStageFilter(val);
            if (val !== "all" && quickView === "shortlisted") {
              setQuickView("all");
            }
          }}
        >
          <option value="all">Semua Tahap</option>
          <option value="new">Baru Masuk</option>
          <option value="shortlisted">Shortlisted</option>
          <option value="interview">Interview</option>
          <option value="offer">Offer</option>
          <option value="rejected">Ditolak</option>
        </Select>
        <div className="relative">
          <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-2.5 pointer-events-none" />
          <Input
            ref={searchInputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama, WA, skill, kampus..."
            className="pl-9"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={
            quickView === "talent_pool"
              ? "Talent Pool masih kosong"
              : quickView === "repeat"
                ? "Belum ada pelamar berulang"
                : quickView === "shortlisted"
                  ? "Belum ada kandidat Shortlist yang cocok"
                  : "Tidak ada pelamar yang cocok"
          }
          description={
            quickView === "talent_pool"
              ? "Talent Pool adalah bank kandidat cadangan yang potensial untuk posisi mendatang. Klik tombol Talent Pool di profil kandidat untuk menyimpannya di sini."
              : quickView === "repeat"
                ? "Daftar ini otomatis terisi jika ada orang yang sama melamar ke lebih dari satu lowongan."
                : "Coba ubah filter lowongan, platform, atau kata kunci pencarian."
          }
          actions={
            quickView !== "all" ||
            jobFilter !== "all" ||
            platformFilter !== "all" ||
            stageFilter !== "all" ||
            query.trim().length > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuickView("all");
                  setJobFilter("all");
                  setPlatformFilter("all");
                  setStageFilter("all");
                  setQuery("");
                }}
              >
                Tampilkan Semua Pelamar
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-zinc-200 overflow-hidden">
            <div className="md:hidden divide-y divide-zinc-200">
              {paged.map((c) => {
                const job = jobById.get(c.job_id);
                const totalApplied = countByHash.get(c.dedup_hash || "") || 1;
                return (
                  <div key={c.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0 font-semibold text-zinc-900">
                        {c.shortlisted ? (
                          <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-400 shrink-0" />
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openPersonTimeline(c)}
                          className="text-left hover:underline cursor-pointer"
                        >
                          {c.nama}
                        </button>
                      </div>
                      <StagePill stage={c.stage} />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                        {job ? job.title : "Tidak diketahui"}
                      </span>
                      {isExternalJobPortal(c.source_platform) ? (
                        <PlatformBadge
                          platform={c.source_platform}
                          secondaryCount={(c.secondary_sources || []).length}
                        />
                      ) : null}
                      {totalApplied > 1 ? (
                        <button
                          type="button"
                          onClick={() => openPersonTimeline(c)}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-medium text-amber-800 cursor-pointer"
                        >
                          <Repeat className="h-2.5 w-2.5" />
                          <span>Melamar {totalApplied} posisi</span>
                        </button>
                      ) : null}
                      {isCandidateBlacklisted(c.talent_tags) ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                          <Ban className="h-2.5 w-2.5" />
                          Blacklist
                        </span>
                      ) : null}
                      {c.talent_pool ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-zinc-100 border border-zinc-300 px-2 py-0.5 text-[10px] font-medium text-zinc-800">
                          <Bookmark className="h-2.5 w-2.5" />
                          Talent Pool
                        </span>
                      ) : null}
                    </div>

                    <div className="text-[11px] text-zinc-500 space-y-0.5">
                      <div className="truncate text-zinc-800">
                        {extractCleanEducation(c)}
                      </div>
                      <div className="truncate">
                        {c.pengalaman_raw ||
                          (c.pengalaman_tahun
                            ? `${c.pengalaman_tahun} thn`
                            : "Belum diisi")}{" "}
                        · {c.lokasi || "Lokasi tidak dicantumkan"}
                      </div>
                    </div>

                    {(c.talent_tags || []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {(c.talent_tags || []).map((t) => (
                          <span
                            key={t}
                            className="rounded-md bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-700"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-100">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full"
                        onClick={() => openPersonTimeline(c)}
                      >
                        <History className="h-3.5 w-3.5" />
                        <span>Riwayat</span>
                      </Button>
                      {job ? (
                        <Link
                          href={`/jobs/${job.slug}?candidate=${c.id}`}
                          className="w-full"
                        >
                          <Button
                            variant="secondary"
                            size="sm"
                            className="w-full"
                          >
                            <span>Buka Profil</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto custom-scroll">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-semibold uppercase text-zinc-500">
                    <th className="py-3 px-4">Pelamar</th>
                    <th className="py-3 px-4">Lowongan</th>
                    <th className="py-3 px-4">Kontak &amp; CV</th>
                    <th className="py-3 px-4">Tahap</th>
                    <th className="py-3 px-4">Pendidikan &amp; Pengalaman</th>
                    <th className="py-3 px-4 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-xs">
                  {paged.map((c) => {
                    const job = jobById.get(c.job_id);
                    const totalApplied = countByHash.get(c.dedup_hash || "") || 1;
                    return (
                      <tr key={c.id} className="hover:bg-zinc-50/80 transition">
                        <td className="py-3 px-4 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-zinc-900">
                            {c.shortlisted ? (
                              <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-400 shrink-0" />
                            ) : null}
                            <button
                              type="button"
                              onClick={() => openPersonTimeline(c)}
                              className="text-left hover:underline cursor-pointer"
                            >
                              {c.nama}
                            </button>
                            {totalApplied > 1 ? (
                              <button
                                type="button"
                                onClick={() => openPersonTimeline(c)}
                                className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                              >
                                <Repeat className="h-2.5 w-2.5" />
                                <span>Melamar {totalApplied} posisi</span>
                              </button>
                            ) : null}
                            {isCandidateBlacklisted(c.talent_tags) ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                          <Ban className="h-2.5 w-2.5" />
                          Blacklist
                        </span>
                      ) : null}
                      {c.talent_pool ? (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-zinc-100 border border-zinc-300 px-2 py-0.5 text-[10px] font-medium text-zinc-800">
                                <Bookmark className="h-2.5 w-2.5" />
                                Talent Pool
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            <span>
                              {c.lokasi || "Lokasi tidak dicantumkan"}
                            </span>
                          </div>
                          {getVisibleTalentTags(c.talent_tags).length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {getVisibleTalentTags(c.talent_tags).map((t) => (
                                <span
                                  key={t}
                                  className="rounded-md bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-700"
                                >
                                  {t}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-medium text-zinc-800 space-y-1">
                          <div>{job ? job.title : "Tidak diketahui"}</div>
                          {isExternalJobPortal(c.source_platform) ? (
                            <PlatformBadge
                              platform={c.source_platform}
                              secondaryCount={(c.secondary_sources || []).length}
                            />
                          ) : null}
                        </td>
                        <td className="py-3 px-4">
                          <div className="space-y-1">
                            {c.phone ? (
                              <div className="font-mono-num text-[11px] text-zinc-800">
                                {c.phone}
                              </div>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                                No. WA belum terbaca
                              </span>
                            )}
                            {c.cv_file_path ? (
                              <div className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                                <FileText className="h-3 w-3 shrink-0" />
                                <span>CV Terlampir</span>
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <StagePill stage={c.stage} />
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="truncate text-zinc-800">
                            {extractCleanEducation(c)}
                          </div>
                          <div className="truncate text-[11px] text-zinc-500">
                            {c.pengalaman_raw ||
                              (c.pengalaman_tahun
                                ? `${c.pengalaman_tahun} thn`
                                : "Belum diisi")}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openPersonTimeline(c)}
                            >
                              <History className="h-3.5 w-3.5" />
                              <span>Riwayat</span>
                            </Button>
                            {job ? (
                              <Link href={`/jobs/${job.slug}?candidate=${c.id}`}>
                                <Button variant="secondary" size="sm">
                                  <span>Buka Profil</span>
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                </Button>
                              </Link>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={filtered.length}
            itemLabel="pelamar"
            onPageChange={setPage}
          />
        </div>
      )}

      <Drawer
        open={Boolean(selectedPerson)}
        onClose={() => setSelectedPerson(null)}
        widthClass="max-w-2xl"
        title={selectedPerson?.nama || "Profil Tunggal Pelamar"}
        subtitle={
          selectedPerson ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              {selectedPerson.lokasi ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  <span>{selectedPerson.lokasi}</span>
                </span>
              ) : null}
              {selectedPerson.email ? (
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3 w-3" />
                  <span>{selectedPerson.email}</span>
                </span>
              ) : null}
              {selectedPerson.phone ? (
                <span className="inline-flex items-center gap-1 font-mono-num">
                  <Phone className="h-3 w-3" />
                  <span>{selectedPerson.phone}</span>
                </span>
              ) : null}
            </div>
          ) : undefined
        }
        headerExtra={
          selectedWaPhone ? (
            <a
              href={`https://api.whatsapp.com/send?phone=${selectedWaPhone}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button variant="secondary" size="sm">
                <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                <span>Chat WhatsApp</span>
              </Button>
            </a>
          ) : undefined
        }
      >
        {selectedPerson && (
          <div className="space-y-5 text-xs">
            <section className="space-y-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
                <Briefcase className="h-3.5 w-3.5 text-zinc-700" />
                <span>
                  Riwayat Lamaran Lintas Lowongan ({personApps.length})
                </span>
              </div>

              {personLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-14 w-full rounded-lg" />
                  <Skeleton className="h-14 w-full rounded-lg" />
                </div>
              ) : personApps.length === 0 ? (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-zinc-500">
                  Belum ada riwayat lamaran ditemukan.
                </div>
              ) : (
                <div className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-200">
                  {personApps.map((app) => (
                    <div
                      key={app.id}
                      className="p-3.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-zinc-900">
                            {app.job_title}
                          </span>
                          <StagePill stage={app.stage} />
                          {isExternalJobPortal(app.source_platform) ? (
                            <PlatformBadge
                              platform={app.source_platform}
                              secondaryCount={(app.secondary_sources || []).length}
                            />
                          ) : null}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          Melamar{" "}
                          {app.tanggal_melamar ||
                            new Date(app.applied_at).toLocaleDateString("id-ID")}
                          {app.whatsapp_invited_at
                            ? ` · Pernah diundang WA ${new Date(
                                app.whatsapp_invited_at
                              ).toLocaleDateString("id-ID")}`
                            : ""}
                        </div>
                      </div>
                      {app.job_slug ? (
                        <Link
                          href={`/jobs/${app.job_slug}?candidate=${app.id}`}
                        >
                          <Button variant="secondary" size="sm">
                            <span>Buka di Lowongan</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {personScorecards.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
                  <Star className="h-3.5 w-3.5 text-amber-500" />
                  <span>
                    Ringkasan Penilaian Interview ({personScorecards.length})
                  </span>
                </div>
                <div className="space-y-2">
                  {personScorecards.map((sc) => {
                    const avg = (
                      (sc.communication +
                        sc.technical +
                        sc.attitude +
                        sc.culture_fit) /
                      4
                    ).toFixed(1);
                    const recLabel =
                      sc.recommendation === "hire"
                        ? "Rekomendasi Terima"
                        : sc.recommendation === "no"
                          ? "Tidak Direkomendasikan"
                          : "Pertimbangkan";
                    return (
                      <div
                        key={sc.id}
                        className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-zinc-900">
                            {sc.job_title} ·{" "}
                            <span className="font-normal text-zinc-600">
                              oleh {sc.reviewer?.full_name || "HR"}
                            </span>
                          </div>
                          <span className="font-mono-num rounded bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-[11px] font-bold text-zinc-900">
                            {avg}/5 · {recLabel}
                          </span>
                        </div>
                        {sc.notes ? (
                          <p className="text-zinc-600 leading-relaxed">
                            {sc.notes}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="space-y-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
                <MessageSquare className="h-3.5 w-3.5 text-zinc-700" />
                <span>Timeline Catatan HR ({personNotes.length})</span>
              </div>

              {personLoading ? (
                <Skeleton className="h-20 w-full rounded-lg" />
              ) : personNotes.length === 0 ? (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-zinc-500">
                  Belum ada catatan HR atau review manager untuk pelamar ini.
                </div>
              ) : (
                <div className="space-y-2">
                  {personNotes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-lg border border-zinc-200 bg-white p-3 space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                        <span className="font-semibold text-zinc-800">
                          {n.author?.full_name || "Tim HR"} · {n.job_title}
                        </span>
                        <span className="font-mono-num">
                          {new Date(n.created_at).toLocaleString("id-ID", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </span>
                      </div>
                      <p className="text-zinc-800 whitespace-pre-wrap leading-relaxed">
                        {n.note}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </Drawer>
    </div>
  );
}
