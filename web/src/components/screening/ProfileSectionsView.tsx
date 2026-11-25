"use client";

import * as React from "react";
import {
  Award,
  BadgeCheck,
  Briefcase,
  Building2,
  ClipboardCheck,
  Compass,
  GraduationCap,
  Languages,
  User,
  Users,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { HighlightText } from "@/components/ui/HighlightText";
import { cn } from "@/lib/cn";
import {
  cleanDisplayText,
  localizeScrapedTerms,
  resolveCleanEducationField,
} from "@/lib/format";
import {
  cleanAboutText,
  hasEnglishProfileContent,
  parseDescriptionLines,
  parseHrQaItems,
  parseSkillChips,
  parseTimelineEntries,
  parseWorkPreferences,
  type DescriptionBlock,
} from "@/lib/profile-sections";
import { splitHighlightSegments } from "@/lib/scoring";
import type { ScoredCandidate } from "@/lib/types";

function DescriptionBlocksView({
  blocks,
  keywords,
}: {
  blocks: DescriptionBlock[];
  keywords: string[];
}) {
  if (blocks.length === 0) return null;
  return (
    <div className="space-y-1.5 pt-1 text-xs text-zinc-700 leading-relaxed">
      {blocks.map((block, idx) => {
        if (block.type === "heading") {
          return (
            <div
              key={idx}
              className="text-[11px] font-semibold text-zinc-900 pt-1.5 first:pt-0"
            >
              <HighlightText text={block.text} keywords={keywords} />
            </div>
          );
        }
        if (block.type === "numbered") {
          return (
            <div key={idx} className="flex items-start gap-2">
              <span className="font-mono-num text-[11px] font-semibold text-zinc-400 shrink-0 min-w-[1.25rem]">
                {block.index}.
              </span>
              <span className="flex-1 min-w-0">
                <HighlightText text={block.text} keywords={keywords} />
              </span>
            </div>
          );
        }
        if (block.type === "bullet") {
          return (
            <div key={idx} className="flex items-start gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 shrink-0 mt-[6px]" />
              <span className="flex-1 min-w-0">
                <HighlightText text={block.text} keywords={keywords} />
              </span>
            </div>
          );
        }
        return (
          <p key={idx}>
            <HighlightText text={block.text} keywords={keywords} />
          </p>
        );
      })}
    </div>
  );
}

function TimelineSectionCard({
  title,
  icon: Icon,
  headerMeta,
  rawText,
  keywords,
  subtitleIcon = "building",
  compact = false,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  headerMeta?: string;
  rawText: string;
  keywords: string[];
  subtitleIcon?: "building" | "badge";
  compact?: boolean;
}) {
  const entries = React.useMemo(() => parseTimelineEntries(rawText), [rawText]);
  const fallbackBlocks = React.useMemo(
    () =>
      entries.length === 0
        ? parseDescriptionLines(cleanDisplayText(rawText).split("\n"))
        : [],
    [entries.length, rawText]
  );

  if (!cleanDisplayText(rawText)) return null;

  const SubtitleIcon = subtitleIcon === "badge" ? BadgeCheck : Building2;

  return (
    <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
      <div
        className={cn(
          "border-b border-zinc-100 bg-zinc-50/70 flex flex-wrap items-center justify-between gap-2",
          compact ? "px-3.5 py-2" : "px-4 py-2.5"
        )}
      >
        <div className="flex items-center gap-2">
          <Icon className="h-3.5 w-3.5 text-zinc-700 shrink-0" />
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-700">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {headerMeta ? (
            <span className="font-mono-num text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5">
              {headerMeta}
            </span>
          ) : null}
          {entries.length > 0 ? (
            <span className="font-mono-num text-[11px] font-medium text-zinc-500">
              {entries.length} entri
            </span>
          ) : null}
        </div>
      </div>

      <div className={compact ? "p-3.5" : "p-4"}>
        {entries.length > 0 ? (
          <div className={compact ? "space-y-4" : "space-y-5"}>
            {entries.map((entry, idx) => {
              const descBlocks = parseDescriptionLines(entry.descriptionLines);
              const isHighlightedNode = idx === 0 || entry.isCurrent;
              return (
                <div
                  key={`${entry.title}-${idx}`}
                  className={cn(
                    "relative pl-4 border-l-2 space-y-1.5",
                    entry.isCurrent ? "border-emerald-300" : "border-zinc-200"
                  )}
                >
                  <span
                    className={cn(
                      "absolute -left-[5px] top-1.5 h-2 w-2 rounded-full",
                      isHighlightedNode
                        ? "bg-emerald-500 ring-2 ring-emerald-100"
                        : "bg-zinc-300"
                    )}
                  />

                  <div
                    className={cn(
                      "flex flex-col gap-1.5",
                      !compact && "sm:flex-row sm:items-start justify-between"
                    )}
                  >
                    <h4 className="text-[13px] font-bold text-zinc-950 leading-snug">
                      <HighlightText text={entry.title} keywords={keywords} />
                    </h4>

                    {(entry.period || entry.duration) && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {entry.period ? (
                          <span
                            className={cn(
                              "font-mono-num text-[11px] font-medium rounded-md border px-2 py-0.5 whitespace-nowrap",
                              entry.isCurrent
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-zinc-100 text-zinc-700 border-zinc-200"
                            )}
                          >
                            {entry.period}
                          </span>
                        ) : null}
                        {entry.duration ? (
                          <span className="font-mono-num text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md px-2 py-0.5 whitespace-nowrap">
                            {entry.duration}
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {(entry.subtitle || entry.badge) && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {entry.subtitle ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700">
                          <SubtitleIcon className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                          <span>
                            <HighlightText
                              text={entry.subtitle}
                              keywords={keywords}
                            />
                          </span>
                        </span>
                      ) : null}
                      {entry.badge ? (
                        <span className="rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          {entry.badge}
                        </span>
                      ) : null}
                    </div>
                  )}

                  <DescriptionBlocksView
                    blocks={descBlocks}
                    keywords={keywords}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <DescriptionBlocksView blocks={fallbackBlocks} keywords={keywords} />
        )}
      </div>
    </section>
  );
}

export function ProfileSectionsView({
  candidate,
  highlightKeywords,
  onTranslateProfile,
  translatingProfile = false,
  compact = false,
}: {
  candidate: ScoredCandidate;
  highlightKeywords: string[];
  onTranslateProfile?: () => Promise<void>;
  translatingProfile?: boolean;
  compact?: boolean;
}) {
  const hrQaItems = React.useMemo(
    () => parseHrQaItems(candidate.informasi_tambahan),
    [candidate.informasi_tambahan]
  );
  const aboutText = React.useMemo(
    () => cleanAboutText(candidate.tentang_saya),
    [candidate.tentang_saya]
  );
  const skillChips = React.useMemo(
    () => parseSkillChips(candidate.skill_kriteria, candidate.skills_list),
    [candidate.skill_kriteria, candidate.skills_list]
  );
  const preferenceGroups = React.useMemo(
    () => parseWorkPreferences(candidate.preferensi_kerja),
    [candidate.preferensi_kerja]
  );

  const expSource = cleanDisplayText(
    candidate.pengalaman_kerja || candidate.tabel_pengalaman
  );
  const eduSource = cleanDisplayText(resolveCleanEducationField(candidate));
  const totalExpBadge = localizeScrapedTerms(
    (candidate.pengalaman_raw || "").trim() ||
      (candidate.pengalaman_tahun ? `${candidate.pengalaman_tahun} thn` : "")
  );

  const showTranslatePrompt =
    Boolean(onTranslateProfile) &&
    hasEnglishProfileContent([
      candidate.tentang_saya,
      candidate.pengalaman_kerja,
      candidate.tabel_pengalaman,
      candidate.pendidikan,
      candidate.tabel_pendidikan,
      candidate.sertifikat,
      candidate.organisasi,
      candidate.informasi_tambahan,
      candidate.ai_summary,
    ]);

  const quickFacts = [
    {
      label: "Domisili",
      value: candidate.lokasi
        ? `${candidate.lokasi}${
            candidate.jarak_km !== null && candidate.jarak_km !== undefined
              ? ` (${candidate.jarak_km} km)`
              : ""
          }`
        : "",
    },
    {
      label: "Total Pengalaman",
      value: totalExpBadge,
    },
    {
      label: "Ekspektasi Gaji",
      value: localizeScrapedTerms((candidate.gaji_raw || "").trim()),
    },
    {
      label: "Usia & Gender",
      value: [
        candidate.usia ? `${candidate.usia} thn` : "",
        localizeScrapedTerms(candidate.gender || ""),
      ]
        .filter(Boolean)
        .join(" · "),
    },
  ].filter((item) => item.value.length > 0);

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {showTranslatePrompt && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-zinc-700 min-w-0">
            <Languages className="h-3.5 w-3.5 text-zinc-700 shrink-0" />
            <span>Terdeteksi teks profil berbahasa Inggris.</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={translatingProfile}
            onClick={onTranslateProfile}
          >
            <Languages className="h-3.5 w-3.5" />
            <span>Terjemahkan ke Indonesia</span>
          </Button>
        </div>
      )}

      {quickFacts.length > 0 && (
        <div
          className={cn(
            "grid grid-cols-2 gap-2",
            !compact && "sm:grid-cols-4"
          )}
        >
          {quickFacts.map((fact) => (
            <div
              key={fact.label}
              className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-2.5 space-y-0.5"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                {fact.label}
              </div>
              <div className="text-xs font-semibold text-zinc-900 leading-snug break-words">
                {fact.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {hrQaItems.length > 0 && (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50/40 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-emerald-200/70 bg-emerald-50/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900">
                Jawaban Pertanyaan HRD
              </h3>
            </div>
            <span className="font-mono-num text-[11px] font-medium text-emerald-700">
              {hrQaItems.length} pertanyaan
            </span>
          </div>
          <div className="p-4 space-y-3 text-xs">
            {hrQaItems.map((qa, idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="font-semibold text-zinc-900 leading-snug">
                  <HighlightText text={qa.question} keywords={highlightKeywords} />
                </div>
                {qa.answers.length > 0 ? (
                  qa.answers.every((a) => a.length <= 60) ? (
                    <div className="flex flex-wrap gap-1.5">
                      {qa.answers.map((ans, aIdx) => (
                        <span
                          key={aIdx}
                          className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-800"
                        >
                          <HighlightText
                            text={ans}
                            keywords={highlightKeywords}
                          />
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-1 text-zinc-700 leading-relaxed">
                      {qa.answers.map((ans, aIdx) => (
                        <p key={aIdx}>
                          <HighlightText
                            text={ans}
                            keywords={highlightKeywords}
                          />
                        </p>
                      ))}
                    </div>
                  )
                ) : null}
              </div>
            ))}
          </div>
        </section>
      )}

      {aboutText ? (
        <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-100 bg-zinc-50/70 flex items-center gap-2">
            <User className="h-3.5 w-3.5 text-zinc-700 shrink-0" />
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-700">
              Tentang Saya
            </h3>
          </div>
          <div className="p-4 text-xs text-zinc-700 whitespace-pre-line leading-relaxed">
            <HighlightText text={aboutText} keywords={highlightKeywords} />
          </div>
        </section>
      ) : null}

      <TimelineSectionCard
        title="Pengalaman Kerja Lengkap"
        icon={Briefcase}
        headerMeta={totalExpBadge || undefined}
        rawText={expSource}
        keywords={highlightKeywords}
        subtitleIcon="building"
        compact={compact}
      />

      <TimelineSectionCard
        title="Pendidikan"
        icon={GraduationCap}
        rawText={eduSource}
        keywords={highlightKeywords}
        subtitleIcon="building"
        compact={compact}
      />

      <TimelineSectionCard
        title="Sertifikat & Pelatihan"
        icon={Award}
        rawText={cleanDisplayText(candidate.sertifikat)}
        keywords={highlightKeywords}
        subtitleIcon="badge"
        compact={compact}
      />

      <TimelineSectionCard
        title="Pengalaman Organisasi & Relawan"
        icon={Users}
        rawText={cleanDisplayText(candidate.organisasi)}
        keywords={highlightKeywords}
        subtitleIcon="badge"
        compact={compact}
      />

      {skillChips.length > 0 && (
        <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-100 bg-zinc-50/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="h-3.5 w-3.5 text-zinc-700 shrink-0" />
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-700">
                Skill &amp; Kriteria
              </h3>
            </div>
            <span className="font-mono-num text-[11px] font-medium text-zinc-500">
              {skillChips.length} skill
            </span>
          </div>
          <div className="p-4 flex flex-wrap gap-1.5">
            {skillChips.map((chip) => {
              const matched = splitHighlightSegments(chip, highlightKeywords).some(
                (seg) => seg.highlight
              );
              return (
                <span
                  key={chip}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-[11px] leading-tight",
                    matched
                      ? "bg-amber-50 border-amber-300 text-zinc-950 font-semibold"
                      : "bg-zinc-50 border-zinc-200 text-zinc-700 font-medium"
                  )}
                >
                  {chip}
                </span>
              );
            })}
          </div>
        </section>
      )}

      {preferenceGroups.length > 0 && (
        <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-100 bg-zinc-50/70 flex items-center gap-2">
            <Compass className="h-3.5 w-3.5 text-zinc-700 shrink-0" />
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-700">
              Preferensi Kerja
            </h3>
          </div>
          <div className="p-4 space-y-3 text-xs">
            {preferenceGroups.map((group) => (
              <div key={group.label} className="space-y-1.5">
                <div className="text-[11px] font-semibold text-zinc-600">
                  {group.label}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {group.items.map((item, idx) => (
                    <span
                      key={`${group.label}-${idx}`}
                      className="rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-800"
                    >
                      <HighlightText text={item} keywords={highlightKeywords} />
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
