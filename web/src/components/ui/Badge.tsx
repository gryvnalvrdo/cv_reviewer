import {
  Briefcase,
  Building2,
  FileUp,
  Globe,
  Link2,
  Mail,
  MessageCircle,
  Share2,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { JOB_STATUS_META, PLATFORM_META, STAGE_META } from "@/lib/constants";
import type { CandidateStage, JobStatus, PlatformSource } from "@/lib/types";
import {
  DEFAULT_SCORE_THRESHOLDS,
  type ScoreThresholds,
} from "@/lib/wa-templates";

export function Badge({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        className
      )}
    >
      {children}
    </span>
  );
}

function PlatformIcon({ platform }: { platform: PlatformSource }) {
  const cls = "h-3 w-3 shrink-0";
  switch (platform) {
    case "glints":
      return <Briefcase className={cls} strokeWidth={1.75} />;
    case "jobstreet":
      return <Building2 className={cls} strokeWidth={1.75} />;
    case "linkedin":
      return <Globe className={cls} strokeWidth={1.75} />;
    case "facebook":
      return <Share2 className={cls} strokeWidth={1.75} />;
    case "email":
      return <Mail className={cls} strokeWidth={1.75} />;
    case "whatsapp":
      return <MessageCircle className={cls} strokeWidth={1.75} />;
    case "apply_link":
      return <Link2 className={cls} strokeWidth={1.75} />;
    case "manual_upload":
    default:
      return <FileUp className={cls} strokeWidth={1.75} />;
  }
}

export function PlatformBadge({
  platform,
  secondaryCount = 0,
  count,
}: {
  platform: PlatformSource;
  secondaryCount?: number;
  count?: number;
}) {
  const meta = PLATFORM_META[platform] || PLATFORM_META.manual_upload;
  return (
    <Badge className={meta.className}>
      <PlatformIcon platform={platform} />
      <span>{meta.label}</span>
      {typeof count === "number" && count > 0 ? (
        <span className="font-mono-num opacity-80">· {count}</span>
      ) : secondaryCount > 0 ? (
        <span className="font-mono-num opacity-80">+{secondaryCount}</span>
      ) : null}
    </Badge>
  );
}

export function StagePill({ stage }: { stage: CandidateStage }) {
  const meta = STAGE_META[stage] || STAGE_META.new;
  return <Badge className={meta.className}>{meta.label}</Badge>;
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const meta = JOB_STATUS_META[status] || JOB_STATUS_META.active;
  return <Badge className={meta.className}>{meta.label}</Badge>;
}

export function ScorePill({
  score,
  unscored = false,
  thresholds,
}: {
  score: number;
  unscored?: boolean;
  thresholds?: ScoreThresholds;
}) {
  if (unscored) {
    return (
      <span className="inline-flex items-center rounded-md border border-zinc-200 bg-zinc-50 text-zinc-500 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap">
        Belum dinilai
      </span>
    );
  }

  const strong = thresholds?.strong ?? DEFAULT_SCORE_THRESHOLDS.strong;
  const medium = thresholds?.medium ?? DEFAULT_SCORE_THRESHOLDS.medium;

  const cls =
    score >= strong
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : score >= medium
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : "bg-rose-50 text-rose-700 border-rose-200";
  const label = score >= strong ? "Cocok" : score >= medium ? "Sedang" : "Kurang";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] whitespace-nowrap",
        cls
      )}
    >
      <span className="font-mono-num font-bold">{score}%</span>
      <span className="font-medium opacity-90">{label}</span>
    </span>
  );
}
