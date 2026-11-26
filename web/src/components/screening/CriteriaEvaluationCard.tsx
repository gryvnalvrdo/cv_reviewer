"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import type { EvaluationReason } from "@/lib/types";

interface ParsedReason {
  points: string;
  label: string;
  detail: string;
  passed: boolean;
  required: boolean;
}

function formatCriterionLabel(rawLabel: string): string {
  if (/^Skill\s*\((?:OR|AND)\)\s*cocok$/i.test(rawLabel)) return "Skill";
  if (/^Lama Pengalaman$/i.test(rawLabel)) return "Pengalaman";
  if (/^Jabatan\/Tugas Kerja$/i.test(rawLabel)) return "Jabatan";
  if (/^Preferensi Lokasi cocok$/i.test(rawLabel)) return "Preferensi Lokasi";
  return rawLabel.replace(/\s*\(di Jawaban HRD\)$/i, " (HRD)").trim();
}

function parseReasonItem(reason: EvaluationReason): ParsedReason {
  const tokenMatch = reason.text.match(/^\[([^\]]+)\]\s*(.+)$/);
  const points = tokenMatch ? tokenMatch[1].trim() : "";
  const body = (tokenMatch ? tokenMatch[2] : reason.text).trim();

  const colonIdx = body.indexOf(":");
  if (colonIdx > 0) {
    const rawLabel = body.slice(0, colonIdx).trim();
    let detail = body.slice(colonIdx + 1).trim();
    const cocokWrap = detail.match(/^Cocok\s*\((.+)\)$/i);
    if (cocokWrap) {
      detail = cocokWrap[1].trim();
    }
    return {
      points,
      label: formatCriterionLabel(rawLabel),
      detail,
      passed: reason.passed,
      required: Boolean(reason.required),
    };
  }

  for (const prefix of ["Gaji ", "Usia ", "Pengalaman ", "Pendidikan ", "Sertifikat "]) {
    if (body.startsWith(prefix)) {
      return {
        points,
        label: prefix.trim(),
        detail: body.slice(prefix.length).trim(),
        passed: reason.passed,
        required: Boolean(reason.required),
      };
    }
  }

  return {
    points,
    label: body,
    detail: "",
    passed: reason.passed,
    required: Boolean(reason.required),
  };
}

export function CriteriaEvaluationCard({
  reasons,
  columns = 2,
}: {
  reasons: EvaluationReason[];
  columns?: 1 | 2;
}) {
  if (reasons.length === 0) return null;

  const passedCount = reasons.filter((r) => r.passed).length;
  const sorted = [...reasons]
    .sort((a, b) => {
      if (a.passed !== b.passed) return Number(a.passed) - Number(b.passed);
      return Number(Boolean(b.required)) - Number(Boolean(a.required));
    })
    .map(parseReasonItem);

  const badgeClass =
    passedCount === reasons.length
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : passedCount > 0
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : "bg-rose-50 text-rose-700 border-rose-200";

  return (
    <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
      <div className="px-4 py-2.5 border-b border-zinc-100 bg-zinc-50/70 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-700">
          Ringkasan Evaluasi Kriteria
        </span>
        <span
          className={`font-mono-num text-[11px] font-semibold rounded-md border px-2 py-0.5 ${badgeClass}`}
        >
          {passedCount}/{reasons.length} terpenuhi
        </span>
      </div>

      <div
        className={`p-3 grid grid-cols-1 ${
          columns === 2 ? "md:grid-cols-2" : ""
        } gap-2`}
      >
        {sorted.map((item, idx) => (
          <div
            key={`${item.label}-${idx}`}
            className={`rounded-lg border px-3 py-2 flex items-start justify-between gap-2.5 ${
              item.passed
                ? "border-zinc-200/80 bg-zinc-50/40"
                : "border-rose-200 bg-rose-50/50"
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              {item.passed ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 space-y-0.5">
                <div
                  className={`flex flex-wrap items-center gap-1.5 text-xs font-semibold leading-snug ${
                    item.passed ? "text-zinc-900" : "text-rose-900"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.required ? (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        item.passed
                          ? "bg-zinc-200/80 text-zinc-700"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      Wajib
                    </span>
                  ) : null}
                </div>
                {item.detail ? (
                  <div
                    className={`text-[11px] leading-snug break-words ${
                      item.passed ? "text-zinc-600" : "text-rose-700"
                    }`}
                  >
                    {item.detail}
                  </div>
                ) : null}
              </div>
            </div>
            {item.points ? (
              <span
                className={`font-mono-num text-[11px] font-semibold rounded border px-1.5 py-0.5 shrink-0 whitespace-nowrap ${
                  item.passed
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-white text-rose-700 border-rose-200"
                }`}
              >
                {item.points}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
