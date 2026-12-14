"use client";

import * as React from "react";
import {
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  MessageSquare,
  Printer,
  Send,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { PlatformBadge, ScorePill, StagePill } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Textarea } from "@/components/ui/Input";
import { PLATFORM_META, STAGE_META } from "@/lib/constants";
import { isImageCvPath } from "@/lib/normalize";
import { openShortlistPrintWindow } from "@/lib/print-shortlist";
import type { ManagerDecision } from "@/lib/share-token";
import type { CandidateStage, EvaluationReason, PlatformSource } from "@/lib/types";

export interface ShareCandidateCardData {
  id: string;
  nama: string;
  stage: CandidateStage;
  source_platform: PlatformSource;
  lokasi: string;
  pengalaman_raw: string;
  gaji_raw: string;
  roleLabel: string;
  educationLabel: string;
  ai_summary: string;
  cv_file_path: string | null;
  score: number;
  unscored?: boolean;
  reasons: EvaluationReason[];
}

export interface ManagerFeedbackItem {
  id: string;
  candidate_id: string;
  reviewerName: string;
  decision: ManagerDecision;
  decisionLabel: string;
  comment: string;
  created_at: string;
}

const DECISION_STYLE: Record<ManagerDecision, string> = {
  approve: "bg-emerald-50 text-emerald-700 border-emerald-200",
  consider: "bg-amber-50 text-amber-800 border-amber-200",
  reject: "bg-rose-50 text-rose-700 border-rose-200",
};

const DECISION_OPTIONS: Array<{
  key: ManagerDecision;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "approve", label: "Pilih untuk Interview", icon: ThumbsUp },
  { key: "consider", label: "Pertimbangkan", icon: Clock },
  { key: "reject", label: "Kurang Cocok", icon: ThumbsDown },
];

export function ShareReviewClient({
  token,
  jobTitle,
  jobLocation,
  sharedBy,
  expiresAtIso,
  candidates,
  initialFeedbacks,
}: {
  token: string;
  jobTitle: string;
  jobLocation: string;
  sharedBy: string;
  expiresAtIso: string;
  candidates: ShareCandidateCardData[];
  initialFeedbacks: ManagerFeedbackItem[];
}) {
  const [reviewerName, setReviewerName] = React.useState("");
  const [feedbacks, setFeedbacks] =
    React.useState<ManagerFeedbackItem[]>(initialFeedbacks);
  const [filterMode, setFilterMode] = React.useState<
    "all" | "approved" | "pending"
  >("all");
  const [draftDecision, setDraftDecision] = React.useState<
    Record<string, ManagerDecision | undefined>
  >({});
  const [draftComment, setDraftComment] = React.useState<
    Record<string, string>
  >({});
  const [submittingId, setSubmittingId] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<Record<string, string>>({});
  const [savedFlag, setSavedFlag] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem("cvr_manager_reviewer_name");
      if (saved) setReviewerName(saved);
    } catch {}
  }, []);

  function updateReviewerName(val: string) {
    setReviewerName(val);
    try {
      window.localStorage.setItem("cvr_manager_reviewer_name", val);
    } catch {}
  }

  const feedbacksByCand = React.useMemo(() => {
    const map = new Map<string, ManagerFeedbackItem[]>();
    for (const f of feedbacks) {
      const list = map.get(f.candidate_id) || [];
      list.push(f);
      map.set(f.candidate_id, list);
    }
    return map;
  }, [feedbacks]);

  const approvedCount = React.useMemo(() => {
    let count = 0;
    for (const c of candidates) {
      const latest = (feedbacksByCand.get(c.id) || [])[0];
      if (latest?.decision === "approve") count++;
    }
    return count;
  }, [candidates, feedbacksByCand]);

  const reviewedCount = React.useMemo(() => {
    let count = 0;
    for (const c of candidates) {
      if ((feedbacksByCand.get(c.id) || []).length > 0) count++;
    }
    return count;
  }, [candidates, feedbacksByCand]);

  const visibleCandidates = React.useMemo(() => {
    return candidates.filter((c) => {
      const list = feedbacksByCand.get(c.id) || [];
      if (filterMode === "approved") {
        return list[0]?.decision === "approve";
      }
      if (filterMode === "pending") {
        return list.length === 0;
      }
      return true;
    });
  }, [candidates, filterMode, feedbacksByCand]);

  async function submitFeedback(candId: string) {
    const cleanName = reviewerName.trim();
    if (cleanName.length < 2) {
      setErrorMsg((prev) => ({
        ...prev,
        [candId]: "Isi nama atau divisi Anda di bagian atas terlebih dahulu.",
      }));
      return;
    }

    const decision = draftDecision[candId];
    if (!decision) {
      setErrorMsg((prev) => ({
        ...prev,
        [candId]:
          "Pilih salah satu keputusan terlebih dahulu (Interview, Pertimbangkan, atau Kurang Cocok).",
      }));
      return;
    }
    const comment = (draftComment[candId] || "").trim();

    setErrorMsg((prev) => ({ ...prev, [candId]: "" }));
    setSubmittingId(candId);
    try {
      const res = await fetch(
        `/api/public/share/${encodeURIComponent(token)}/feedback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            candidate_id: candId,
            reviewer_name: cleanName,
            decision,
            comment,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.item) {
        setErrorMsg((prev) => ({
          ...prev,
          [candId]: data.error || "Gagal mengirim penilaian.",
        }));
        return;
      }

      setFeedbacks((prev) => [data.item as ManagerFeedbackItem, ...prev]);
      setDraftComment((prev) => ({ ...prev, [candId]: "" }));
      setSavedFlag((prev) => ({ ...prev, [candId]: true }));
    } catch {
      setErrorMsg((prev) => ({
        ...prev,
        [candId]: "Gagal menghubungi server.",
      }));
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <main className="min-h-screen bg-zinc-50 py-8 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-5">
        <header className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
            <span className="font-semibold uppercase tracking-wide text-zinc-700">
              Review Shortlist untuk Manager
            </span>
            <span>
              Dibagikan oleh {sharedBy} · Berlaku s/d{" "}
              {new Date(expiresAtIso).toLocaleDateString("id-ID")}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h1 className="text-xl font-bold text-zinc-900">{jobTitle}</h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                {jobLocation ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{jobLocation}</span>
                  </span>
                ) : null}
                <span>·</span>
                <span className="font-mono-num text-zinc-800 font-medium">
                  {candidates.length} kandidat terpilih
                </span>
                <span>·</span>
                <span className="font-mono-num text-emerald-700 font-medium">
                  {approvedCount} dipilih Interview
                </span>
                <span>·</span>
                <span className="font-mono-num text-zinc-600">
                  {reviewedCount}/{candidates.length} sudah direview
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const sourceList =
                    visibleCandidates.length > 0 ? visibleCandidates : candidates;
                  openShortlistPrintWindow({
                    companyName: `Review Manager (${sharedBy})`,
                    jobTitle,
                    jobLocation,
                    items: sourceList.map((c) => {
                      const latestFb = (feedbacksByCand.get(c.id) || [])[0];
                      return {
                        nama: c.nama,
                        score: c.score,
                        stageLabel: STAGE_META[c.stage]?.label || c.stage,
                        platformLabel:
                          PLATFORM_META[c.source_platform]?.label ||
                          c.source_platform,
                        lokasi: c.lokasi,
                        pengalaman: c.pengalaman_raw,
                        pendidikan: c.educationLabel,
                        gaji: c.gaji_raw,
                        summary: c.ai_summary,
                        highlights: [
                          ...(latestFb
                            ? [`Manager (${latestFb.reviewerName}): ${latestFb.decisionLabel}`]
                            : []),
                          ...c.reasons
                            .filter((r) => r.passed)
                            .slice(0, 4)
                            .map((r) => r.text.replace(/^\[[^\]]+\]\s*/, "")),
                        ],
                      };
                    }),
                  });
                }}
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Cetak / PDF</span>
              </Button>
              <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 text-xs font-medium">
                {(
                  [
                    ["all", `Semua (${candidates.length})`],
                    ["approved", `Interview (${approvedCount})`],
                    [
                      "pending",
                      `Belum Direview (${candidates.length - reviewedCount})`,
                    ],
                  ] as const
                ).map(([mode, lbl]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFilterMode(mode)}
                    className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                      filterMode === mode
                        ? "bg-white text-zinc-900 shadow-2xs"
                        : "text-zinc-600 hover:text-zinc-900"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <label
              htmlFor="manager-reviewer-name"
              className="text-xs font-medium text-zinc-700 shrink-0"
            >
              Nama / Divisi Penilai:
            </label>
            <div className="sm:w-72">
              <Input
                id="manager-reviewer-name"
                compact
                value={reviewerName}
                onChange={(e) => updateReviewerName(e.target.value)}
                placeholder="Contoh: Pak Hendra (Finance Manager)"
              />
            </div>
            <span className="text-[11px] text-zinc-500">
              Keputusan &amp; catatan Anda langsung masuk ke Catatan HR.
            </span>
          </div>
        </header>

        <div className="space-y-3">
          {visibleCandidates.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="Belum ada kandidat di filter ini"
              description="Ubah tab filter di atas untuk melihat daftar kandidat lainnya."
              actions={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setFilterMode("all")}
                >
                  Tampilkan Semua
                </Button>
              }
            />
          ) : null}
          {visibleCandidates.map((cand, idx) => {
            const candFeedbacks = feedbacksByCand.get(cand.id) || [];
            const selectedDec = draftDecision[cand.id];
            const cvPath = cand.cv_file_path || "";
            const cvDocLabel = isImageCvPath(cvPath)
              ? "Lihat Foto CV"
              : cvPath.toLowerCase().endsWith(".docx")
                ? "Lihat CV DOCX"
                : "Lihat CV PDF";
            return (
              <article
                key={cand.id}
                className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-xs text-zinc-500">
                        #{idx + 1}
                      </span>
                      <h2 className="text-base font-bold text-zinc-900">
                        {cand.nama}
                      </h2>
                      <StagePill stage={cand.stage} />
                      <PlatformBadge platform={cand.source_platform} />
                    </div>
                    <div className="text-xs text-zinc-700">
                      {cand.roleLabel} · {cand.educationLabel}
                    </div>
                    <div className="text-[11px] text-zinc-500 flex flex-wrap gap-2">
                      {cand.lokasi ? <span>{cand.lokasi}</span> : null}
                      {cand.pengalaman_raw ? (
                        <span>· {cand.pengalaman_raw}</span>
                      ) : null}
                      {cand.gaji_raw ? (
                        <span>· Gaji: {cand.gaji_raw}</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <ScorePill
                      score={cand.score}
                      unscored={Boolean(cand.unscored)}
                    />
                    {cand.cv_file_path ? (
                      <a
                        href={`/api/public/share/${encodeURIComponent(
                          token
                        )}/cv/${cand.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonClasses({
                          variant: "secondary",
                          size: "sm",
                        })}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>{cvDocLabel}</span>
                      </a>
                    ) : null}
                  </div>
                </div>

                {cand.ai_summary ? (
                  <div className="rounded-lg bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 text-xs text-zinc-700 leading-relaxed">
                    {cand.ai_summary}
                  </div>
                ) : null}

                {cand.reasons.filter((r) => r.passed).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {cand.reasons
                      .filter((r) => r.passed)
                      .slice(0, 6)
                      .map((r, rIdx) => (
                        <span
                          key={rIdx}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] text-emerald-800"
                        >
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span>{r.text.replace(/^\[[^\]]+\]\s*/, "")}</span>
                        </span>
                      ))}
                  </div>
                )}

                {candFeedbacks.length > 0 && (
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 space-y-2 text-xs">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-700">
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Penilaian Manager ({candFeedbacks.length})</span>
                    </div>
                    <div className="space-y-1.5">
                      {candFeedbacks.map((fb) => (
                        <div
                          key={fb.id}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-zinc-200 bg-white px-3 py-2"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-zinc-900">
                                {fb.reviewerName}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                  DECISION_STYLE[fb.decision]
                                }`}
                              >
                                {fb.decisionLabel}
                              </span>
                            </div>
                            {fb.comment ? (
                              <p className="text-zinc-700">{fb.comment}</p>
                            ) : null}
                          </div>
                          <span className="font-mono-num text-[10px] text-zinc-400">
                            {new Date(fb.created_at).toLocaleString("id-ID", {
                              dateStyle: "short",
                              timeStyle: "short",
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-zinc-200 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {DECISION_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = selectedDec === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() =>
                            setDraftDecision((prev) => ({
                              ...prev,
                              [cand.id]: opt.key,
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                            active
                              ? "bg-zinc-900 text-white border-zinc-900"
                              : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                    <div className="flex-1">
                      <Textarea
                        rows={2}
                        value={draftComment[cand.id] || ""}
                        onChange={(e) =>
                          setDraftComment((prev) => ({
                            ...prev,
                            [cand.id]: e.target.value,
                          }))
                        }
                        placeholder="Catatan tambahan untuk tim HR (misal: jadwalkan interview minggu depan)..."
                        className="min-h-[54px] text-xs"
                      />
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!selectedDec}
                      loading={submittingId === cand.id}
                      onClick={() => void submitFeedback(cand.id)}
                      className="shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Kirim Penilaian</span>
                    </Button>
                  </div>

                  {errorMsg[cand.id] ? (
                    <p className="text-[11px] text-rose-600">
                      {errorMsg[cand.id]}
                    </p>
                  ) : savedFlag[cand.id] ? (
                    <p className="text-[11px] text-emerald-700 font-medium">
                      Penilaian terkirim dan otomatis tercatat di sistem HR.
                    </p>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </main>
  );
}
