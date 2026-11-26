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
}: {
  score: number;
  unscored?: boolean;
}) {
  if (unscored) {
    return (
      <div className="inline-flex flex-col items-center justify-center rounded-lg border border-zinc-200 bg-zinc-100 text-zinc-600 px-2.5 py-1 min-w-[60px]">
        <span className="text-[11px] font-semibold leading-tight">Belum</span>
        <span className="text-[10px] font-medium leading-tight">dinilai</span>
      </div>
    );
  }

  const cls =
    score >= 70
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : score >= 50
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : "bg-rose-50 text-rose-700 border-rose-200";
  const label = score >= 70 ? "Cocok" : score >= 50 ? "Sedang" : "Kurang";

  return (
    <div
      className={cn(
        "inline-flex flex-col items-center justify-center rounded-lg border px-2.5 py-1 min-w-[60px]",
        cls
      )}
    >
      <span className="font-mono-num text-sm font-bold leading-tight">
        {score}%
      </span>
      <span className="text-[10px] font-medium leading-tight">{label}</span>
    </div>
  );
}
