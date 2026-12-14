"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Briefcase,
  Check,
  Copy,
  Download,
  HardDrive,
  KeyRound,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { AnalyticsClient } from "@/components/analytics/AnalyticsClient";
import { useOnlineUserIds } from "@/components/layout/PresenceContext";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  canAssignTargetRole,
  canManageTargetUser,
  formatRoleLabel,
  isAdminOrAbove,
  isSuperAdmin,
  resolvePrimarySuperAdminId,
} from "@/lib/roles";
import { createClient } from "@/lib/supabase/client";
import type {
  ActivityLog,
  CandidateRecord,
  JobRecord,
  Profile,
  UserRole,
} from "@/lib/types";
import {
  DEFAULT_WA_SETTINGS,
  renderShareShortlistWaMessage,
  renderWaTemplate,
  TIMEZONE_CONFIG,
  type TimezoneCode,
  type WorkspaceWaSettings,
} from "@/lib/wa-templates";

const LOG_PAGE_SIZE = 25;

interface TokenRow {
  id: string;
  user_id: string;
  label: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

interface SystemStatusPayload {
  storage: {
    totalBytes: number;
    totalMb: number;
    fileCount: number;
    quotaMb: number;
    usagePercent: number;
    orphanCount: number;
    orphanBytes: number;
    orphanMb: number;
    topJobs: Array<{
      jobId: string;
      title: string;
      slug: string;
      status: string;
      fileCount: number;
      totalBytes: number;
    }>;
  };
  diagnostics: {
    databaseOk: boolean;
    storageOk: boolean;
    aiGatewayConfigured: boolean;
    documentScannerActive: boolean;
    rateLimitBackend: "postgres" | "memory";
    hasActiveSuperAdmin: boolean;
    superAdminCount: number;
    activeUsersCount: number;
  };
}

function generateStrongPassword(length = 12): string {
  const charset = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#!";
  const values = new Uint32Array(length);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(values);
  } else {
    for (let i = 0; i < length; i++) {
      values[i] = Math.floor(Math.random() * charset.length);
    }
  }
  return Array.from(values, (v) => charset[v % charset.length]).join("");
}

type SettingsTab =
  | "team"
  | "analytics"
  | "activity"
  | "tokens"
  | "wa"
  | "storage";

function resolveInitialTab(raw: string | undefined, isAdmin: boolean): SettingsTab {
  if (raw === "analytics" && isAdmin) return "analytics";
  if (raw === "tokens" || raw === "activity" || raw === "wa" || raw === "storage") {
    return raw;
  }
  return "team";
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

function formatLastSeenLabel(iso: string | undefined): string {
  if (!iso) return "Belum pernah masuk";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "Belum pernah masuk";
  const diffMs = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 2) return "Baru saja";
  if (mins < 60) return `${mins} mnt lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} hari lalu`;
  return new Date(ts).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
}

export function SettingsClient({
  currentUser,
  initialTokens,
  initialTeam,
  initialWaSettings = DEFAULT_WA_SETTINGS,
  initialTab,
  analyticsJobs = [],
  analyticsCandidates = [],
  allJobs = [],
  initialJobAccess = {},
  lastSignInByUser = {},
}: {
  currentUser: Profile;
  initialTokens: TokenRow[];
  initialTeam: Profile[];
  initialWaSettings?: WorkspaceWaSettings;
  initialTab?: string;
  analyticsJobs?: JobRecord[];
  analyticsCandidates?: CandidateRecord[];
  allJobs?: Array<{ id: string; title: string; status: string }>;
  initialJobAccess?: Record<string, string[]>;
  lastSignInByUser?: Record<string, string>;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const onlineUserIds = useOnlineUserIds();
  const isAdmin = isAdminOrAbove(currentUser.role);
  const isItSuperAdmin = isSuperAdmin(currentUser.role);
  const [tab, setTab] = React.useState<SettingsTab>(() =>
    resolveInitialTab(initialTab, isAdmin)
  );

  React.useEffect(() => {
    setTab(resolveInitialTab(initialTab, isAdmin));
  }, [initialTab, isAdmin]);

  const [tokens, setTokens] = React.useState<TokenRow[]>(initialTokens);

  const [team, setTeam] = React.useState<Profile[]>(initialTeam);
  const sortedTeam = React.useMemo(() => {
    const rank: Record<UserRole, number> = {
      super_admin: 0,
      admin: 1,
      recruiter: 2,
    };
    return [...team].sort((a, b) => {
      const diff = (rank[a.role] ?? 9) - (rank[b.role] ?? 9);
      if (diff !== 0) return diff;
      return (a.full_name || a.email).localeCompare(b.full_name || b.email);
    });
  }, [team]);
  const tokenCountByUser = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tokens) {
      if (t.revoked_at) continue;
      map.set(t.user_id, (map.get(t.user_id) || 0) + 1);
    }
    return map;
  }, [tokens]);
  const hasActiveSuperAdmin = React.useMemo(
    () => team.some((m) => m.role === "super_admin" && m.is_active),
    [team]
  );
  const primarySuperAdminId = React.useMemo(
    () => resolvePrimarySuperAdminId(team),
    [team]
  );
  const actorIsPrimarySuperAdmin = currentUser.id === primarySuperAdminId;
  const [addMemberOpen, setAddMemberOpen] = React.useState(false);
  const [newFullName, setNewFullName] = React.useState("");
  const [newEmail, setNewEmail] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [copiedCreatePass, setCopiedCreatePass] = React.useState(false);
  const [newRole, setNewRole] = React.useState<UserRole>("recruiter");
  const [creatingUser, setCreatingUser] = React.useState(false);

  const [selfPassOpen, setSelfPassOpen] = React.useState(false);
  const [selfPassNew, setSelfPassNew] = React.useState("");
  const [selfPassConfirm, setSelfPassConfirm] = React.useState("");
  const [savingSelfPass, setSavingSelfPass] = React.useState(false);

  const [resetTarget, setResetTarget] = React.useState<Profile | null>(null);
  const [resetPassValue, setResetPassValue] = React.useState("");
  const [copiedResetPass, setCopiedResetPass] = React.useState(false);
  const [savingResetPass, setSavingResetPass] = React.useState(false);
  const [updatingMemberId, setUpdatingMemberId] = React.useState<string | null>(
    null
  );
  const [loggingOutId, setLoggingOutId] = React.useState<string | null>(null);
  const [deleteMemberTarget, setDeleteMemberTarget] =
    React.useState<Profile | null>(null);
  const [deletingMember, setDeletingMember] = React.useState(false);

  const [openMenu, setOpenMenu] = React.useState<{
    member: Profile;
    top: number;
    right: number;
  } | null>(null);
  const [mobileActionTarget, setMobileActionTarget] =
    React.useState<Profile | null>(null);
  const [editNameTarget, setEditNameTarget] = React.useState<Profile | null>(
    null
  );
  const [editNameValue, setEditNameValue] = React.useState("");
  const [savingName, setSavingName] = React.useState(false);

  const [jobAccessByUser, setJobAccessByUser] =
    React.useState<Record<string, string[]>>(initialJobAccess);
  const [accessTarget, setAccessTarget] = React.useState<Profile | null>(null);
  const [accessDraftIds, setAccessDraftIds] = React.useState<string[]>([]);
  const [savingAccess, setSavingAccess] = React.useState(false);

  const [confirmCritical, setConfirmCritical] = React.useState<{
    member: Profile;
    type: "deactivate" | "force_logout";
  } | null>(null);
  const [runningCritical, setRunningCritical] = React.useState(false);

  React.useEffect(() => {
    setJobAccessByUser(initialJobAccess);
  }, [initialJobAccess]);

  React.useEffect(() => {
    if (!openMenu) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-member-menu]")) return;
      setOpenMenu(null);
    }
    function handleClose() {
      setOpenMenu(null);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenMenu(null);
    }
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("resize", handleClose);
    window.addEventListener("scroll", handleClose, true);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("resize", handleClose);
      window.removeEventListener("scroll", handleClose, true);
      window.removeEventListener("keydown", handleKey);
    };
  }, [openMenu]);

  React.useEffect(() => {
    setTeam(initialTeam);
  }, [initialTeam]);

  React.useEffect(() => {
    setTokens(initialTokens);
  }, [initialTokens]);

  const [logs, setLogs] = React.useState<ActivityLog[]>([]);
  const [logsLoading, setLogsLoading] = React.useState(false);
  const [logsNeedsMigration, setLogsNeedsMigration] = React.useState(false);
  const [actorFilter, setActorFilter] = React.useState("all");
  const [roleFilter, setRoleFilter] = React.useState<"all" | UserRole>("all");
  const [logQuery, setLogQuery] = React.useState("");
  const [logPage, setLogPage] = React.useState(1);

  const [cleanableCount, setCleanableCount] = React.useState<number | null>(
    null
  );
  const [cleaningStorage, setCleaningStorage] = React.useState(false);
  const [systemStatus, setSystemStatus] =
    React.useState<SystemStatusPayload | null>(null);
  const [systemLoading, setSystemLoading] = React.useState(false);
  const [cleaningOrphans, setCleaningOrphans] = React.useState(false);

  const [waSettings, setWaSettings] =
    React.useState<WorkspaceWaSettings>(initialWaSettings);
  const [savingWa, setSavingWa] = React.useState(false);
  const [newRejectReasonDraft, setNewRejectReasonDraft] = React.useState("");
  const [newQuestionTplDraft, setNewQuestionTplDraft] = React.useState("");

  React.useEffect(() => {
    setWaSettings(initialWaSettings);
  }, [initialWaSettings]);

  const loadSystemDiagnostics = React.useCallback(() => {
    setSystemLoading(true);
    Promise.all([
      fetch("/api/storage/cleanup")
        .then((r) => r.json())
        .catch(() => null),
      fetch("/api/system/status")
        .then((r) => r.json())
        .catch(() => null),
    ])
      .then(([cleanupJson, statusJson]) => {
        if (cleanupJson?.ok) {
          setCleanableCount(cleanupJson.cleanableCount ?? 0);
        } else if (cleanableCount === null) {
          setCleanableCount(0);
        }
        if (statusJson?.ok && statusJson.storage && statusJson.diagnostics) {
          setSystemStatus({
            storage: statusJson.storage,
            diagnostics: statusJson.diagnostics,
          });
        }
      })
      .finally(() => setSystemLoading(false));
  }, [cleanableCount]);

  React.useEffect(() => {
    if (tab === "activity" && isAdmin) {
      setLogsLoading(true);
      fetch(
        `/api/activity?actor_id=${encodeURIComponent(actorFilter)}&role=${encodeURIComponent(roleFilter)}`
      )
        .then((r) => r.json())
        .then((d) => {
          setLogs(d.logs || []);
          setLogsNeedsMigration(Boolean(d.needsMigration));
        })
        .catch(() => {})
        .finally(() => setLogsLoading(false));
    }
    if (tab === "storage" && isAdmin) {
      loadSystemDiagnostics();
    }
  }, [tab, actorFilter, roleFilter, isAdmin, loadSystemDiagnostics]);

  const filteredLogs = React.useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (log) =>
        log.summary.toLowerCase().includes(q) ||
        log.actor_name.toLowerCase().includes(q)
    );
  }, [logs, logQuery]);

  React.useEffect(() => {
    setLogPage(1);
  }, [roleFilter, actorFilter, logQuery, logs.length]);

  const logTotalPages = Math.max(
    1,
    Math.ceil(filteredLogs.length / LOG_PAGE_SIZE)
  );
  const pagedLogs = React.useMemo(() => {
    const start = (logPage - 1) * LOG_PAGE_SIZE;
    return filteredLogs.slice(start, start + LOG_PAGE_SIZE);
  }, [filteredLogs, logPage]);

  async function revokeToken(id: string) {
    try {
      const res = await fetch(`/api/tokens?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        showToast("Gagal mencabut perangkat.", "error");
        return;
      }
      setTokens((prev) => prev.filter((t) => t.id !== id));
      router.refresh();
      showToast("Koneksi perangkat ekstensi dicabut.", "info");
    } catch {
      showToast("Gagal menghubungi server.", "error");
    }
  }

  async function handleCreateTeamUser(e: React.FormEvent) {
    e.preventDefault();
    setCreatingUser(true);
    try {
      const res = await fetch("/api/team/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: newFullName.trim(),
          email: newEmail.trim(),
          password: newPassword,
          role: newRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal membuat akun baru.", "error");
        return;
      }
      setTeam((prev) => [...prev, data.profile]);
      setNewFullName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("recruiter");
      setAddMemberOpen(false);
      showToast(`Akun ${data.profile.full_name} berhasil dibuat.`, "success");
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setCreatingUser(false);
    }
  }

  async function updateMember(
    userId: string,
    patch: { full_name?: string; role?: UserRole; is_active?: boolean }
  ) {
    const prevTeam = team;
    setTeam((prev) =>
      prev.map((m) => (m.id === userId ? { ...m, ...patch } : m))
    );
    setUpdatingMemberId(userId);
    try {
      const res = await fetch("/api/team", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, ...patch }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTeam(prevTeam);
        showToast(d.error || "Gagal memperbarui anggota tim.", "error");
        return false;
      }
      if (d.profile) {
        setTeam((prev) =>
          prev.map((m) => (m.id === userId ? { ...m, ...d.profile } : m))
        );
      }
      router.refresh();
      showToast(
        patch.full_name !== undefined
          ? "Nama anggota diperbarui."
          : patch.role !== undefined
            ? "Role anggota diperbarui."
            : "Status akun anggota diperbarui.",
        "success"
      );
      return true;
    } catch {
      setTeam(prevTeam);
      showToast("Gagal menghubungi server.", "error");
      return false;
    } finally {
      setUpdatingMemberId(null);
    }
  }

  async function handleSaveEditName(e: React.FormEvent) {
    e.preventDefault();
    if (!editNameTarget || editNameValue.trim().length < 2) {
      showToast("Nama lengkap minimal 2 karakter.", "error");
      return;
    }
    setSavingName(true);
    try {
      const ok = await updateMember(editNameTarget.id, {
        full_name: editNameValue.trim(),
      });
      if (ok) {
        setEditNameTarget(null);
      }
    } finally {
      setSavingName(false);
    }
  }

  async function handleSaveJobAccess() {
    if (!accessTarget) return;
    setSavingAccess(true);
    try {
      const res = await fetch("/api/team/job-access", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: accessTarget.id,
          job_ids: accessDraftIds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "Gagal menyimpan akses lowongan.", "error");
        return;
      }
      setJobAccessByUser((prev) => ({
        ...prev,
        [accessTarget.id]: data.job_ids || [],
      }));
      setAccessTarget(null);
      router.refresh();
      showToast(
        accessDraftIds.length === 0
          ? `Akses semua lowongan dibuka untuk ${accessTarget.full_name || accessTarget.email}.`
          : `Akses ${accessDraftIds.length} lowongan diterapkan.`,
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setSavingAccess(false);
    }
  }

  async function handleConfirmCriticalAction() {
    if (!confirmCritical) return;
    setRunningCritical(true);
    try {
      if (confirmCritical.type === "force_logout") {
        await handleForceLogout(confirmCritical.member);
      } else {
        await updateMember(confirmCritical.member.id, { is_active: false });
      }
      setConfirmCritical(null);
    } finally {
      setRunningCritical(false);
    }
  }

  async function handleDeleteMember() {
    if (!deleteMemberTarget) return;
    const display = deleteMemberTarget.full_name || deleteMemberTarget.email;
    setDeletingMember(true);
    try {
      const res = await fetch(
        `/api/team?user_id=${encodeURIComponent(deleteMemberTarget.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "Gagal menghapus akun anggota tim.", "error");
        return;
      }
      setTeam((prev) => prev.filter((m) => m.id !== deleteMemberTarget.id));
      setDeleteMemberTarget(null);
      router.refresh();
      showToast(`Akun ${display} dihapus permanen.`, "success");
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setDeletingMember(false);
    }
  }

  async function handleChangeOwnPassword(e: React.FormEvent) {
    e.preventDefault();
    if (selfPassNew.length < 8) {
      showToast("Kata sandi baru minimal 8 karakter.", "error");
      return;
    }
    if (selfPassNew !== selfPassConfirm) {
      showToast("Konfirmasi kata sandi tidak cocok.", "error");
      return;
    }
    setSavingSelfPass(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: selfPassNew,
      });
      if (error) {
        showToast(error.message || "Gagal memperbarui kata sandi.", "error");
        return;
      }
      setSelfPassOpen(false);
      setSelfPassNew("");
      setSelfPassConfirm("");
      showToast("Kata sandi akun Anda berhasil diperbarui.", "success");
    } finally {
      setSavingSelfPass(false);
    }
  }

  async function handleAdminResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget || resetPassValue.length < 8) {
      showToast("Kata sandi baru minimal 8 karakter.", "error");
      return;
    }
    setSavingResetPass(true);
    try {
      const res = await fetch("/api/team/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: resetTarget.id,
          new_password: resetPassValue,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal mereset kata sandi.", "error");
        return;
      }
      setResetTarget(null);
      setResetPassValue("");
      showToast(
        `Kata sandi untuk ${resetTarget.full_name || resetTarget.email} berhasil direset.`,
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setSavingResetPass(false);
    }
  }

  async function handleForceLogout(member: Profile) {
    const display = member.full_name || member.email;
    setLoggingOutId(member.id);
    try {
      const res = await fetch("/api/team/force-logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: member.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "Gagal mengeluarkan sesi akun.", "error");
        return;
      }
      setTokens((prev) => prev.filter((t) => t.user_id !== member.id));
      router.refresh();
      showToast(
        data.note
          ? data.note
          : `Seluruh sesi aktif dan token ekstensi milik ${display} telah dihentikan.`,
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setLoggingOutId(null);
    }
  }

  async function handleCleanupOrphans() {
    setCleaningOrphans(true);
    try {
      const res = await fetch("/api/system/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cleanup_orphans" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "Gagal membersihkan file yatim.", "error");
        return;
      }
      showToast(
        `${data.deletedFiles ?? 0} file yatim berhasil dihapus dari penyimpanan.`,
        "success"
      );
      loadSystemDiagnostics();
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setCleaningOrphans(false);
    }
  }

  function handleExportLogsCsv() {
    if (filteredLogs.length === 0) return;
    const headers = ["Waktu", "Nama", "Role", "Aksi", "Ringkasan"];
    const escapeCell = (val: string) =>
      `"${String(val || "").replace(/"/g, '""')}"`;
    const rows = filteredLogs.map((log) => [
      new Date(log.created_at).toISOString(),
      log.actor_name,
      formatRoleLabel(log.actor_role),
      log.action,
      log.summary,
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map(escapeCell).join(","))
      .join("\n");
    const blob = new Blob([`\uFEFF${csv}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `riwayat-aktivitas-hr-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function runStorageCleanup() {
    setCleaningStorage(true);
    try {
      const res = await fetch("/api/storage/cleanup", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal membersihkan storage.", "error");
        return;
      }
      setCleanableCount(0);
      loadSystemDiagnostics();
      showToast(
        `${data.cleanedCount} file PDF tidak terpakai berhasil dibersihkan.`,
        "success"
      );
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setCleaningStorage(false);
    }
  }

  async function saveWaSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingWa(true);
    try {
      const res = await fetch("/api/settings/wa-templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(waSettings),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "Gagal menyimpan template WhatsApp.", "error");
        return;
      }
      if (data.settings) {
        setWaSettings(data.settings);
      }
      router.refresh();
      showToast("Pengaturan workspace, standar skor & template WA disimpan.", "success");
    } catch {
      showToast("Gagal menghubungi server.", "error");
    } finally {
      setSavingWa(false);
    }
  }

  const tabs: Array<{
    key: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
    { key: "team", label: "Tim & Akun HR", icon: Shield },
    {
      key: "analytics",
      label: "Laporan & Funnel",
      icon: BarChart3,
      adminOnly: true,
    },
    {
      key: "activity",
      label: "Riwayat Aktivitas",
      icon: Activity,
      adminOnly: true,
    },
    { key: "tokens", label: "Perangkat Chrome", icon: KeyRound },
    {
      key: "wa",
      label: "Workspace & WA",
      icon: MessageCircle,
      adminOnly: true,
    },
    {
      key: "storage",
      label: isItSuperAdmin ? "Penyimpanan & Sistem" : "Penyimpanan PDF",
      icon: HardDrive,
      adminOnly: true,
    },
  ];

  return (
    <div className="w-full space-y-5">
      <div>
        <h1 className="text-[22px] leading-7 font-bold text-zinc-900 tracking-tight">
          Pengaturan &amp; Tim HR
        </h1>
        <p className="text-xs text-zinc-500 mt-1">
          Kelola tim HR, laporan rekrutmen, riwayat aktivitas, perangkat Chrome,
          template WA, dan penyimpanan sistem.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 sm:gap-1 sm:border-b sm:border-zinc-200">
        {tabs
          .filter((t) => !t.adminOnly || isAdmin)
          .map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs transition cursor-pointer rounded-lg sm:rounded-none border sm:border-0 sm:border-b-2 sm:-mb-px whitespace-nowrap ${
                  active
                    ? "bg-zinc-900 text-white border-zinc-900 sm:bg-transparent sm:border-zinc-900 sm:text-zinc-950 font-semibold"
                    : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50 sm:bg-transparent sm:border-transparent sm:text-zinc-500 sm:hover:text-zinc-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
      </div>

      {tab === "analytics" && isAdmin && (
        <AnalyticsClient
          jobs={analyticsJobs}
          candidates={analyticsCandidates}
          embedded
          scoreThresholds={waSettings.score_thresholds}
        />
      )}

      {tab === "team" && (
        <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/70">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-zinc-700" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Anggota Tim HR ({team.length}) ·{" "}
                <span className="font-normal text-emerald-700">
                  {
                    team.filter(
                      (m) =>
                        m.is_active &&
                        (m.id === currentUser.id || onlineUserIds.has(m.id))
                    ).length
                  }{" "}
                  online
                </span>
              </h2>
            </div>

            {isAdmin && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setNewFullName("");
                  setNewEmail("");
                  setNewPassword("");
                  setCopiedCreatePass(false);
                  setNewRole("recruiter");
                  setAddMemberOpen(true);
                }}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Tambah Anggota</span>
              </Button>
            )}
          </div>

          <div className="md:hidden divide-y divide-zinc-200">
            {sortedTeam.map((m) => {
              const display = m.full_name || m.email;
              const isPrimarySuperAdmin = m.id === primarySuperAdminId;
              const roleLabel = isPrimarySuperAdmin
                ? `${formatRoleLabel(m.role)} · Utama`
                : formatRoleLabel(m.role);
              const deviceCount = tokenCountByUser.get(m.id) || 0;
              const scopedJobCount = (jobAccessByUser[m.id] || []).length;
              const canManageMember =
                m.id !== currentUser.id &&
                canManageTargetUser(
                  currentUser.role,
                  m.role,
                  hasActiveSuperAdmin,
                  {
                    actorIsPrimarySuperAdmin,
                    targetIsPrimarySuperAdmin: isPrimarySuperAdmin,
                  }
                );
              return (
                <div key={m.id} className="p-4 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-9 w-9 rounded-full bg-zinc-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                        {getInitials(display) || "HR"}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-zinc-900 truncate">
                            {display}
                          </span>
                          {m.id === currentUser.id ? (
                            <span className="rounded-md bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700">
                              Anda
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate">
                          {m.email}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {!m.is_active ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
                          <span>Dinonaktifkan</span>
                        </span>
                      ) : m.id === currentUser.id || onlineUserIds.has(m.id) ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                          <span>Online</span>
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] font-semibold text-zinc-600">
                            <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
                            <span>Offline</span>
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            {formatLastSeenLabel(lastSignInByUser[m.id])}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-zinc-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-3 text-[11px] text-zinc-600">
                      <span>Perangkat &amp; Akses</span>
                      <span className="font-medium text-zinc-800">
                        {deviceCount > 0 ? `${deviceCount} Chrome` : "Belum ada Chrome"}
                        {m.role === "recruiter"
                          ? ` · ${
                              scopedJobCount > 0
                                ? `${scopedJobCount} loker`
                                : "Semua loker"
                            }`
                          : ""}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] font-medium text-zinc-500">
                        Role Akses
                      </span>
                      {canManageMember ? (
                        <div className="w-44">
                          <Select
                            compact
                            aria-label={`Role untuk ${display}`}
                            disabled={updatingMemberId === m.id}
                            value={m.role}
                            onChange={(e) =>
                              void updateMember(m.id, {
                                role: e.target.value as UserRole,
                              })
                            }
                          >
                            {canAssignTargetRole(
                              currentUser.role,
                              "super_admin",
                              hasActiveSuperAdmin,
                              { actorIsPrimarySuperAdmin }
                            ) && (
                              <option value="super_admin">Super Admin (IT)</option>
                            )}
                            {canAssignTargetRole(
                              currentUser.role,
                              "admin",
                              hasActiveSuperAdmin,
                              { actorIsPrimarySuperAdmin }
                            ) && <option value="admin">HR Admin</option>}
                            <option value="recruiter">HR Staff</option>
                          </Select>
                        </div>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                            m.role === "super_admin"
                              ? "border-zinc-300 bg-zinc-100 text-zinc-900"
                              : "border-zinc-200 bg-zinc-50 text-zinc-700"
                          }`}
                        >
                          {m.role === "super_admin" && (
                            <ShieldCheck className="h-3 w-3" />
                          )}
                          <span>{roleLabel}</span>
                        </span>
                      )}
                    </div>

                    {m.id === currentUser.id ? (
                      <Button
                        variant="secondary"
                        size="md"
                        className="w-full min-h-[44px] justify-center"
                        onClick={() => {
                          setSelfPassNew("");
                          setSelfPassConfirm("");
                          setSelfPassOpen(true);
                        }}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Ganti Sandi</span>
                      </Button>
                    ) : canManageMember ? (
                      <Button
                        variant="secondary"
                        size="md"
                        className="w-full min-h-[44px] justify-center"
                        loading={
                          updatingMemberId === m.id || loggingOutId === m.id
                        }
                        onClick={() => setMobileActionTarget(m)}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                        <span>Kelola Akun</span>
                      </Button>
                    ) : (
                      <span className="inline-block text-[11px] text-zinc-400">
                        {m.role === "super_admin" || m.role === "admin"
                          ? "Dikelola Super Admin (IT)"
                          : "Anggota tim"}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-semibold uppercase text-zinc-500">
                  <th className="py-2.5 px-5">Anggota</th>
                  <th className="py-2.5 px-4 w-32">Status</th>
                  <th className="py-2.5 px-4 w-44">Perangkat &amp; Akses</th>
                  <th className="py-2.5 px-4 w-48">Role</th>
                  <th className="py-2.5 px-5 w-36 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {sortedTeam.map((m) => {
                  const display = m.full_name || m.email;
                  const isPrimarySuperAdmin = m.id === primarySuperAdminId;
                  const roleLabel = isPrimarySuperAdmin
                    ? `${formatRoleLabel(m.role)} · Utama`
                    : formatRoleLabel(m.role);
                  const deviceCount = tokenCountByUser.get(m.id) || 0;
                  const scopedJobCount = (jobAccessByUser[m.id] || []).length;
                  const canManageMember =
                    m.id !== currentUser.id &&
                    canManageTargetUser(
                      currentUser.role,
                      m.role,
                      hasActiveSuperAdmin,
                      {
                        actorIsPrimarySuperAdmin,
                        targetIsPrimarySuperAdmin: isPrimarySuperAdmin,
                      }
                    );
                  return (
                    <tr key={m.id} className="hover:bg-zinc-50/60">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-8 w-8 rounded-full bg-zinc-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                            {getInitials(display) || "HR"}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-zinc-900 truncate">
                                {display}
                              </span>
                              {m.id === currentUser.id ? (
                                <span className="rounded-md bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700">
                                  Anda
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] text-zinc-500 truncate">
                              {m.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {!m.is_active ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
                            <span>Dinonaktifkan</span>
                          </span>
                        ) : m.id === currentUser.id || onlineUserIds.has(m.id) ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                            <span>Online</span>
                          </span>
                        ) : (
                          <div>
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600">
                              <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
                              <span>Offline</span>
                            </span>
                            <div className="text-[10px] text-zinc-400 mt-0.5">
                              {formatLastSeenLabel(lastSignInByUser[m.id])}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-[11px] text-zinc-600">
                        <div>
                          {deviceCount > 0
                            ? `${deviceCount} Chrome aktif`
                            : "Belum ada Chrome"}
                        </div>
                        {m.role === "recruiter" && (
                          <div className="text-zinc-400 mt-0.5">
                            {scopedJobCount > 0
                              ? `${scopedJobCount} loker terbatas`
                              : "Semua lowongan"}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {canManageMember ? (
                          <div className="w-40">
                            <Select
                              compact
                              aria-label={`Role untuk ${display}`}
                              disabled={updatingMemberId === m.id}
                              value={m.role}
                              onChange={(e) =>
                                void updateMember(m.id, {
                                  role: e.target.value as UserRole,
                                })
                              }
                            >
                              {canAssignTargetRole(
                                currentUser.role,
                                "super_admin",
                                hasActiveSuperAdmin,
                                { actorIsPrimarySuperAdmin }
                              ) && (
                                <option value="super_admin">Super Admin (IT)</option>
                              )}
                              {canAssignTargetRole(
                                currentUser.role,
                                "admin",
                                hasActiveSuperAdmin,
                                { actorIsPrimarySuperAdmin }
                              ) && <option value="admin">HR Admin</option>}
                              <option value="recruiter">HR Staff</option>
                            </Select>
                          </div>
                        ) : (
                          <span
                            className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                              m.role === "super_admin"
                                ? "border-zinc-300 bg-zinc-100 text-zinc-900"
                                : "border-zinc-200 bg-zinc-50 text-zinc-700"
                            }`}
                          >
                            {m.role === "super_admin" && (
                              <ShieldCheck className="h-3 w-3" />
                            )}
                            <span>{roleLabel}</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {m.id === currentUser.id ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setSelfPassNew("");
                              setSelfPassConfirm("");
                              setSelfPassOpen(true);
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            <span>Ganti Sandi</span>
                          </Button>
                        ) : canManageMember ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            data-member-menu="trigger"
                            className="h-8 w-8 border border-zinc-200 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100"
                            aria-label={`Menu aksi untuk ${display}`}
                            loading={
                              updatingMemberId === m.id || loggingOutId === m.id
                            }
                            onClick={(e) => {
                              if (openMenu?.member.id === m.id) {
                                setOpenMenu(null);
                                return;
                              }
                              const rect =
                                e.currentTarget.getBoundingClientRect();
                              setOpenMenu({
                                member: m,
                                top: rect.bottom + 6,
                                right: Math.max(
                                  12,
                                  window.innerWidth - rect.right
                                ),
                              });
                            }}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        ) : (
                          <span className="text-[11px] text-zinc-400">
                            {m.role === "super_admin" || m.role === "admin"
                              ? "Super Admin (IT)"
                              : "Anggota tim"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "activity" && isAdmin && (
        <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-zinc-50/70">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-zinc-700" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Riwayat Aktivitas Tim HR ({filteredLogs.length})
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
              <div className="w-full sm:w-40">
                <Select
                  compact
                  aria-label="Filter role pelaku"
                  value={roleFilter}
                  onChange={(e) =>
                    setRoleFilter(e.target.value as "all" | UserRole)
                  }
                >
                  <option value="all">Semua Role</option>
                  <option value="super_admin">Super Admin (IT)</option>
                  <option value="admin">HR Admin</option>
                  <option value="recruiter">HR Staff</option>
                </Select>
              </div>
              <div className="w-full sm:w-48">
                <Select
                  compact
                  aria-label="Filter nama pelaku"
                  value={actorFilter}
                  onChange={(e) => setActorFilter(e.target.value)}
                >
                  <option value="all">Semua Pelaku</option>
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name || m.email}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="relative col-span-2 sm:w-52">
                <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-2.5 pointer-events-none" />
                <Input
                  compact
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  placeholder="Cari aktivitas..."
                  className="pl-8"
                />
              </div>
              {isItSuperAdmin && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={filteredLogs.length === 0}
                  onClick={handleExportLogsCsv}
                  className="col-span-2 sm:col-span-1 justify-center"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </Button>
              )}
            </div>
          </div>

          {logsNeedsMigration ? (
            <div className="m-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              Tabel <code className="font-mono-num">activity_logs</code> belum
              aktif di database. Jalankan file SQL{" "}
              <code className="font-mono-num">
                supabase/migrations/202611240002_phase2_features.sql
              </code>{" "}
              terlebih dahulu.
            </div>
          ) : logsLoading ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-semibold uppercase text-zinc-500">
                    <th className="py-2.5 px-4">Waktu</th>
                    <th className="py-2.5 px-4">Pelaku</th>
                    <th className="py-2.5 px-4">Role</th>
                    <th className="py-2.5 px-4">Aktivitas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i}>
                      <td className="py-3 px-4">
                        <Skeleton className="h-3.5 w-28" />
                      </td>
                      <td className="py-3 px-4">
                        <Skeleton className="h-3.5 w-32" />
                      </td>
                      <td className="py-3 px-4">
                        <Skeleton className="h-5 w-16 rounded-md" />
                      </td>
                      <td className="py-3 px-4">
                        <Skeleton className="h-3.5 w-72 max-w-full" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              Belum ada aktivitas yang cocok.
            </div>
          ) : (
            <div>
              <div className="md:hidden divide-y divide-zinc-200">
                {pagedLogs.map((log) => (
                  <div key={log.id} className="p-4 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-zinc-900 truncate">
                          {log.actor_name}
                        </span>
                        <span className="rounded-md bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 shrink-0">
                          {formatRoleLabel(log.actor_role)}
                        </span>
                      </div>
                      <span className="font-mono-num text-[10px] text-zinc-500 shrink-0">
                        {new Date(log.created_at).toLocaleString("id-ID", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </span>
                    </div>
                    <p className="text-zinc-700 leading-relaxed">
                      {log.summary}
                    </p>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-semibold uppercase text-zinc-500">
                      <th className="py-2.5 px-4">Waktu</th>
                      <th className="py-2.5 px-4">Pelaku</th>
                      <th className="py-2.5 px-4">Role</th>
                      <th className="py-2.5 px-4">Aktivitas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {pagedLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-zinc-50">
                        <td className="py-2.5 px-4 font-mono-num text-[11px] text-zinc-500 whitespace-nowrap">
                          {new Date(log.created_at).toLocaleString("id-ID", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-zinc-900 whitespace-nowrap">
                          {log.actor_name}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="rounded-md bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-[10px] font-semibold text-zinc-700">
                            {formatRoleLabel(log.actor_role)}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-zinc-700">
                          {log.summary}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={logPage}
                totalPages={logTotalPages}
                totalItems={filteredLogs.length}
                itemLabel="aktivitas"
                onPageChange={setLogPage}
                className="rounded-none border-x-0 border-b-0 border-t"
              />
            </div>
          )}
        </section>
      )}

      {tab === "tokens" && (() => {
        const activeTokens = tokens.filter((t) => !t.revoked_at);
        const teamById = new Map(team.map((m) => [m.id, m]));
        return (
          <div className="space-y-4">
            <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
              <div className="px-5 py-3.5 border-b border-zinc-200 bg-zinc-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-zinc-700" />
                    <h2 className="text-sm font-semibold text-zinc-900">
                      {isAdmin
                        ? `Perangkat Chrome Aktif Tim (${activeTokens.length})`
                        : `Perangkat Chrome Aktif (${activeTokens.length})`}
                    </h2>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    {isAdmin
                      ? "Seluruh browser anggota tim HR yang terhubung ke ekstensi Chrome. Setiap tarikan pelamar dari Glints & JobStreet otomatis tercatat di Riwayat Aktivitas."
                      : `Daftar browser atau laptop yang terhubung ke akun Anda (${currentUser.email}). Jika login ekstensi di laptop lain, perangkatnya muncul di sini dan bisa dicabut jarak jauh.`}
                  </p>
                </div>
                <Link href="/import?tab=extension" className="shrink-0">
                  <Button variant="secondary" size="sm">
                    <span>Pasang / Hubungkan Ekstensi</span>
                  </Button>
                </Link>
              </div>

              <div className="divide-y divide-zinc-200">
                {activeTokens.length === 0 ? (
                  <div className="p-6 text-xs text-zinc-500 text-center">
                    {isAdmin
                      ? "Belum ada anggota tim HR yang menghubungkan Chrome Extension."
                      : "Belum ada perangkat Chrome aktif untuk akun Anda."}
                  </div>
                ) : (
                  activeTokens.map((t) => {
                    const owner = teamById.get(t.user_id);
                    const ownerName =
                      owner?.full_name || owner?.email || currentUser.full_name || currentUser.email;
                    const ownerRoleLabel = formatRoleLabel(owner?.role);
                    const createdLabel = new Date(
                      t.created_at
                    ).toLocaleDateString("id-ID");
                    const lastUsedLabel = t.last_used_at
                      ? `Terakhir dipakai ${new Date(
                          t.last_used_at
                        ).toLocaleDateString("id-ID")}`
                      : "Belum dipakai menarik data";
                    return (
                      <div
                        key={t.id}
                        className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          {isAdmin ? (
                            <>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-zinc-900">
                                  {ownerName}
                                </span>
                                {owner && (
                                  <span className="rounded-md bg-zinc-100 border border-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700">
                                    {ownerRoleLabel}
                                  </span>
                                )}
                                <span className="text-zinc-400">·</span>
                                <span className="font-medium text-zinc-700">
                                  {t.label}
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                {owner?.email ? (
                                  <>
                                    <span>{owner.email}</span>
                                    <span>·</span>
                                  </>
                                ) : null}
                                <span>Terhubung {createdLabel}</span>
                                <span>·</span>
                                <span>{lastUsedLabel}</span>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="font-semibold text-zinc-900">
                                {t.label}
                              </div>
                              <div className="text-[11px] text-zinc-500">
                                Terhubung {createdLabel} · {lastUsedLabel}
                              </div>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {isAdmin && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setActorFilter(t.user_id);
                                setTab("activity");
                              }}
                            >
                              <Activity className="h-3.5 w-3.5" />
                              <span>Aktivitas</span>
                            </Button>
                          )}
                          {(t.user_id === currentUser.id ||
                            Boolean(
                              owner &&
                                canManageTargetUser(
                                  currentUser.role,
                                  owner.role,
                                  hasActiveSuperAdmin,
                                  {
                                    actorIsPrimarySuperAdmin,
                                    targetIsPrimarySuperAdmin:
                                      owner.id === primarySuperAdminId,
                                  }
                                )
                            )) && (
                            <Button
                              variant="destructive-outline"
                              size="sm"
                              onClick={() => void revokeToken(t.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Cabut</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        );
      })()}

      {tab === "wa" && isAdmin && (
        <form
          onSubmit={saveWaSettings}
          className="rounded-xl border border-zinc-200 bg-white overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/70">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-zinc-700" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Pengaturan Workspace, Standar Skor &amp; Template WA
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setWaSettings(DEFAULT_WA_SETTINGS)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset ke Bawaan</span>
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={savingWa}>
                <span>Simpan Pengaturan</span>
              </Button>
            </div>
          </div>

          <div className="p-5 space-y-6 text-xs">
            <div className="space-y-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Identitas Portal &amp; Jadwal Default
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Nama Portal
                  </label>
                  <Input
                    required
                    value={waSettings.app_name}
                    onChange={(e) =>
                      setWaSettings((s) => ({
                        ...s,
                        app_name: e.target.value,
                      }))
                    }
                    placeholder="Contoh: CV Reviewer"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Subjudul Portal
                  </label>
                  <Input
                    required
                    value={waSettings.app_subtitle}
                    onChange={(e) =>
                      setWaSettings((s) => ({
                        ...s,
                        app_subtitle: e.target.value,
                      }))
                    }
                    placeholder="Contoh: Rekrutmen Internal"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Nama Perusahaan / Pengirim
                  </label>
                  <Input
                    required
                    value={waSettings.company_name}
                    onChange={(e) =>
                      setWaSettings((s) => ({
                        ...s,
                        company_name: e.target.value,
                      }))
                    }
                    placeholder="Contoh: Tim HR PT Maju Jaya"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Contoh Kota Penempatan
                  </label>
                  <Input
                    required
                    value={waSettings.default_city}
                    onChange={(e) =>
                      setWaSettings((s) => ({
                        ...s,
                        default_city: e.target.value,
                      }))
                    }
                    placeholder="Contoh: Jakarta / Makassar"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Lokasi Interview Default / Link Maps
                  </label>
                  <Input
                    required
                    value={waSettings.default_location}
                    onChange={(e) =>
                      setWaSettings((s) => ({
                        ...s,
                        default_location: e.target.value,
                      }))
                    }
                    placeholder="Google Meet / Alamat Kantor"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Zona Waktu Kantor
                  </label>
                  <Select
                    value={waSettings.timezone}
                    onChange={(e) =>
                      setWaSettings((s) => ({
                        ...s,
                        timezone: e.target.value as TimezoneCode,
                      }))
                    }
                  >
                    {(Object.keys(TIMEZONE_CONFIG) as TimezoneCode[]).map((tz) => (
                      <option key={tz} value={tz}>
                        {TIMEZONE_CONFIG[tz].label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Jam Interview Default
                  </label>
                  <Input
                    type="time"
                    value={waSettings.default_interview_time}
                    onChange={(e) =>
                      setWaSettings((s) => ({
                        ...s,
                        default_interview_time: e.target.value || "10:00",
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Durasi Interview (Menit)
                  </label>
                  <Input
                    type="number"
                    min={15}
                    max={240}
                    step={5}
                    value={waSettings.default_interview_duration_minutes}
                    onChange={(e) =>
                      setWaSettings((s) => ({
                        ...s,
                        default_interview_duration_minutes: Math.max(
                          15,
                          Math.min(240, Number(e.target.value) || 60)
                        ),
                      }))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-5 space-y-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Standar Skor &amp; Label Scorecard Interview
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Batas Skor Cocok (%)
                  </label>
                  <Input
                    type="number"
                    min={50}
                    max={99}
                    value={waSettings.score_thresholds.strong}
                    onChange={(e) => {
                      const nextStrong = Math.max(
                        50,
                        Math.min(99, Number(e.target.value) || 75)
                      );
                      setWaSettings((s) => ({
                        ...s,
                        score_thresholds: {
                          strong: nextStrong,
                          medium: Math.min(
                            s.score_thresholds.medium,
                            nextStrong - 5
                          ),
                        },
                      }));
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Batas Skor Sedang (%)
                  </label>
                  <Input
                    type="number"
                    min={10}
                    max={Math.min(90, waSettings.score_thresholds.strong - 5)}
                    value={waSettings.score_thresholds.medium}
                    onChange={(e) => {
                      const maxMed = Math.min(
                        90,
                        waSettings.score_thresholds.strong - 5
                      );
                      const nextMed = Math.max(
                        10,
                        Math.min(maxMed, Number(e.target.value) || 50)
                      );
                      setWaSettings((s) => ({
                        ...s,
                        score_thresholds: {
                          ...s.score_thresholds,
                          medium: nextMed,
                        },
                      }));
                    }}
                  />
                </div>
                {(
                  [
                    ["communication", "Dimensi 1 Scorecard"],
                    ["technical", "Dimensi 2 Scorecard"],
                    ["attitude", "Dimensi 3 Scorecard"],
                    ["culture_fit", "Dimensi 4 Scorecard"],
                  ] as const
                ).map(([dimKey, dimTitle]) => (
                  <div key={dimKey} className="space-y-1">
                    <label className="text-xs font-medium text-zinc-700">
                      {dimTitle}
                    </label>
                    <Input
                      required
                      maxLength={40}
                      value={waSettings.scorecard_labels[dimKey]}
                      onChange={(e) =>
                        setWaSettings((s) => ({
                          ...s,
                          scorecard_labels: {
                            ...s.scorecard_labels,
                            [dimKey]: e.target.value,
                          },
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-800 block">
                  Daftar Alasan Penolakan ({waSettings.reject_reasons.length}/20)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {waSettings.reject_reasons.map((reason) => (
                    <span
                      key={reason}
                      className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] text-zinc-800"
                    >
                      <span>{reason}</span>
                      {waSettings.reject_reasons.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Hapus alasan ${reason}`}
                          onClick={() =>
                            setWaSettings((s) => ({
                              ...s,
                              reject_reasons: s.reject_reasons.filter(
                                (r) => r !== reason
                              ),
                            }))
                          }
                          className="text-zinc-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    compact
                    value={newRejectReasonDraft}
                    onChange={(e) => setNewRejectReasonDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const val = newRejectReasonDraft.trim();
                        if (
                          val &&
                          waSettings.reject_reasons.length < 20 &&
                          !waSettings.reject_reasons.some(
                            (r) => r.toLowerCase() === val.toLowerCase()
                          )
                        ) {
                          setWaSettings((s) => ({
                            ...s,
                            reject_reasons: [...s.reject_reasons, val],
                          }));
                          setNewRejectReasonDraft("");
                        }
                      }
                    }}
                    placeholder="Tambah alasan penolakan baru..."
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const val = newRejectReasonDraft.trim();
                      if (
                        val &&
                        waSettings.reject_reasons.length < 20 &&
                        !waSettings.reject_reasons.some(
                          (r) => r.toLowerCase() === val.toLowerCase()
                        )
                      ) {
                        setWaSettings((s) => ({
                          ...s,
                          reject_reasons: [...s.reject_reasons, val],
                        }));
                        setNewRejectReasonDraft("");
                      }
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah</span>
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-800 block">
                  Template Pertanyaan Screening Cepat (
                  {waSettings.screening_question_templates.length}/20)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {waSettings.screening_question_templates.map((tpl) => (
                    <span
                      key={tpl}
                      className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] text-zinc-800"
                    >
                      <span>{tpl}</span>
                      {waSettings.screening_question_templates.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Hapus template pertanyaan ${tpl}`}
                          onClick={() =>
                            setWaSettings((s) => ({
                              ...s,
                              screening_question_templates:
                                s.screening_question_templates.filter(
                                  (t) => t !== tpl
                                ),
                            }))
                          }
                          className="text-zinc-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    compact
                    value={newQuestionTplDraft}
                    onChange={(e) => setNewQuestionTplDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const val = newQuestionTplDraft.trim();
                        if (
                          val &&
                          waSettings.screening_question_templates.length < 20 &&
                          !waSettings.screening_question_templates.some(
                            (t) => t.toLowerCase() === val.toLowerCase()
                          )
                        ) {
                          setWaSettings((s) => ({
                            ...s,
                            screening_question_templates: [
                              ...s.screening_question_templates,
                              val,
                            ],
                          }));
                          setNewQuestionTplDraft("");
                        }
                      }
                    }}
                    placeholder="Tambah template pertanyaan screening..."
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const val = newQuestionTplDraft.trim();
                      if (
                        val &&
                        waSettings.screening_question_templates.length < 20 &&
                        !waSettings.screening_question_templates.some(
                          (t) => t.toLowerCase() === val.toLowerCase()
                        )
                      ) {
                        setWaSettings((s) => ({
                          ...s,
                          screening_question_templates: [
                            ...s.screening_question_templates,
                            val,
                          ],
                        }));
                        setNewQuestionTplDraft("");
                      }
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah</span>
                  </Button>
                </div>
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-5 space-y-4">
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600">
                <span className="font-semibold text-zinc-800 mr-1">
                  Variabel pesan kandidat:
                </span>
                {[
                  "{nama}",
                  "{posisi}",
                  "{tanggal}",
                  "{jam}",
                  "{zona_waktu}",
                  "{lokasi}",
                  "{perusahaan}",
                ].map((token) => (
                  <code
                    key={token}
                    className="rounded bg-white border border-zinc-200 px-1.5 py-0.5 text-zinc-800 font-medium"
                  >
                    {token}
                  </code>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {(
                  [
                    ["interview", "Template Undangan Interview"],
                    ["test", "Template Tes Praktik"],
                    ["reminder", "Template Pengingat Jadwal"],
                    ["reject", "Template Belum Lolos"],
                  ] as const
                ).map(([tplKey, tplLabel]) => (
                  <div key={tplKey} className="space-y-1.5">
                    <label className="text-xs font-semibold text-zinc-800 block">
                      {tplLabel}
                    </label>
                    <Textarea
                      rows={4}
                      value={waSettings.templates[tplKey]}
                      onChange={(e) =>
                        setWaSettings((s) => ({
                          ...s,
                          templates: {
                            ...s.templates,
                            [tplKey]: e.target.value,
                          },
                        }))
                      }
                    />
                    <div className="rounded-md border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-[11px] text-zinc-600 leading-relaxed">
                      <span className="font-semibold text-zinc-800">
                        Contoh hasil:{" "}
                      </span>
                      {renderWaTemplate(waSettings, tplKey, {
                        nama: "Budi Santoso",
                        posisi: "Finance & Accounting",
                        dateStr: "2026-12-01",
                        timeStr: waSettings.default_interview_time,
                      })}
                    </div>
                  </div>
                ))}

                <div className="lg:col-span-2 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-zinc-800">
                      Template Bagikan Shortlist ke Manager
                    </label>
                    <span className="text-[11px] text-zinc-500">
                      Variabel: <code>{"{posisi}"}</code> ·{" "}
                      <code>{"{jumlah}"}</code> · <code>{"{link}"}</code> ·{" "}
                      <code>{"{perusahaan}"}</code>
                    </span>
                  </div>
                  <Textarea
                    rows={3}
                    value={waSettings.templates.share_shortlist}
                    onChange={(e) =>
                      setWaSettings((s) => ({
                        ...s,
                        templates: {
                          ...s.templates,
                          share_shortlist: e.target.value,
                        },
                      }))
                    }
                  />
                  <div className="rounded-md border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-[11px] text-zinc-600 leading-relaxed">
                    <span className="font-semibold text-zinc-800">
                      Contoh hasil:{" "}
                    </span>
                    {renderShareShortlistWaMessage(waSettings, {
                      posisi: "Finance & Accounting",
                      jumlah: 5,
                      link: "https://karir.contoh.co.id/share/abc123",
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {tab === "storage" && isAdmin && (
        <div className="space-y-4">
          <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-zinc-700" />
                <h2 className="text-sm font-semibold text-zinc-900">
                  Kapasitas Penyimpanan Lampiran CV
                </h2>
              </div>
              <Button
                variant="secondary"
                size="sm"
                loading={systemLoading}
                onClick={loadSystemDiagnostics}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Muat Ulang</span>
              </Button>
            </div>

            {systemLoading && !systemStatus ? (
              <div className="space-y-3">
                <Skeleton className="h-3.5 w-52" />
                <Skeleton className="h-2.5 w-full rounded-full" />
              </div>
            ) : systemStatus ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-zinc-700">
                      Terpakai{" "}
                      <strong className="font-mono-num text-zinc-950">
                        {systemStatus.storage.totalMb.toLocaleString("id-ID")} MB
                      </strong>{" "}
                      dari target{" "}
                      <strong className="font-mono-num text-zinc-950">
                        {systemStatus.storage.quotaMb.toLocaleString("id-ID")} MB
                      </strong>
                    </span>
                    <span className="font-mono-num text-[11px] font-semibold text-zinc-600">
                      {systemStatus.storage.fileCount} file ({systemStatus.storage.usagePercent}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 border border-zinc-200">
                    <div
                      className={`h-full transition-all ${
                        systemStatus.storage.usagePercent >= 85
                          ? "bg-rose-600"
                          : systemStatus.storage.usagePercent >= 65
                            ? "bg-amber-500"
                            : "bg-emerald-600"
                      }`}
                      style={{ width: `${systemStatus.storage.usagePercent}%` }}
                    />
                  </div>
                </div>

                {systemStatus.storage.topJobs.length > 0 && (
                  <div className="rounded-lg border border-zinc-200 divide-y divide-zinc-200">
                    <div className="bg-zinc-50 px-3.5 py-2 text-[11px] font-semibold uppercase text-zinc-500">
                      Penggunaan Ruang Terbesar per Lowongan
                    </div>
                    {systemStatus.storage.topJobs.map((item) => (
                      <div
                        key={item.jobId}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          {item.slug ? (
                            <Link
                              href={`/jobs/${item.slug}`}
                              className="font-medium text-zinc-900 hover:underline truncate block"
                            >
                              {item.title}
                            </Link>
                          ) : (
                            <span className="font-medium text-zinc-700 truncate block">
                              {item.title}
                            </span>
                          )}
                          <span className="text-[11px] text-zinc-500">
                            {item.fileCount} file
                          </span>
                        </div>
                        <span className="font-mono-num font-semibold text-zinc-800 shrink-0">
                          {(item.totalBytes / (1024 * 1024)).toFixed(2)} MB
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-zinc-900">
                      File Yatim (Tidak Terhubung ke Kandidat):{" "}
                      <span className="font-mono-num">
                        {systemStatus.storage.orphanCount} file ({systemStatus.storage.orphanMb} MB)
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Sisa file dari kandidat atau lowongan yang pernah dihapus sebelumnya.
                    </div>
                  </div>
                  {isItSuperAdmin ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={cleaningOrphans}
                      disabled={systemStatus.storage.orphanCount === 0}
                      onClick={handleCleanupOrphans}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Bersihkan File Yatim</span>
                    </Button>
                  ) : (
                    <span className="text-[11px] text-zinc-500 shrink-0">
                      Dibersihkan oleh Super Admin (IT)
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                Ringkasan kapasitas belum dapat dimuat.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-zinc-700" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Pembersihan File PDF Lama
              </h2>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Agar kapasitas penyimpanan tetap hemat meski menampung ribuan
              pelamar, Super Admin atau HR Admin dapat menghapus file lampiran
              CV fisik dari kandidat yang berstatus <strong>Ditolak</strong> atau
              berada di lowongan yang sudah <strong>Ditutup</strong>. Seluruh
              data teks profil dan catatan HR tetap aman tersimpan di database.
            </p>

            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-zinc-900">
                  File PDF Siap Dibersihkan:{" "}
                  <span className="font-mono-num text-zinc-900">
                    {cleanableCount === null ? (
                      <Skeleton className="inline-block h-3.5 w-14 align-middle" />
                    ) : (
                      `${cleanableCount} file`
                    )}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-500">
                  Hanya menghapus file lampiran milik kandidat Ditolak atau
                  lowongan Ditutup.
                </div>
              </div>
              <Button
                variant="destructive-outline"
                size="sm"
                loading={cleaningStorage}
                disabled={!cleanableCount}
                onClick={runStorageCleanup}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Bersihkan Sekarang</span>
              </Button>
            </div>
          </section>

          {systemStatus && (
            <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-zinc-700" />
                <h2 className="text-sm font-semibold text-zinc-900">
                  Diagnostik Keamanan &amp; Layanan Sistem
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-zinc-600">Database PostgreSQL</span>
                  <span
                    className={`font-semibold ${
                      systemStatus.diagnostics.databaseOk
                        ? "text-emerald-700"
                        : "text-rose-700"
                    }`}
                  >
                    {systemStatus.diagnostics.databaseOk ? "Aktif" : "Gangguan"}
                  </span>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-zinc-600">Storage Bucket Privat</span>
                  <span
                    className={`font-semibold ${
                      systemStatus.diagnostics.storageOk
                        ? "text-emerald-700"
                        : "text-rose-700"
                    }`}
                  >
                    {systemStatus.diagnostics.storageOk ? "Terhubung" : "Gangguan"}
                  </span>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-zinc-600">Parser CV &amp; Screening</span>
                  <span className="font-semibold text-emerald-700">
                    {systemStatus.diagnostics.aiGatewayConfigured
                      ? "AI Gateway Aktif"
                      : "Lokal (Cepat)"}
                  </span>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-zinc-600">Pemindai Struktur PDF/DOCX</span>
                  <span className="font-semibold text-emerald-700">
                    Aktif (Ketat)
                  </span>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-zinc-600">Rate Limiter Portal</span>
                  <span
                    className={`font-semibold ${
                      systemStatus.diagnostics.rateLimitBackend === "postgres"
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {systemStatus.diagnostics.rateLimitBackend === "postgres"
                      ? "Terpusat (PostgreSQL)"
                      : "Memori (Fallback)"}
                  </span>
                </div>

                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-zinc-600">Akun Super Admin (IT)</span>
                  <span
                    className={`font-semibold ${
                      systemStatus.diagnostics.hasActiveSuperAdmin
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    {systemStatus.diagnostics.hasActiveSuperAdmin
                      ? `${systemStatus.diagnostics.superAdminCount} Aktif`
                      : "Belum Ditetapkan"}
                  </span>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      <Modal
        open={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        maxWidthClass="max-w-md"
        title="Tambah Anggota Tim HR"
        subtitle="Buat akun baru agar HR Staff atau HR Admin dapat masuk dan menyaring pelamar."
        footer={
          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 w-full sm:w-auto">
            <Button
              variant="secondary"
              className="w-full sm:w-auto justify-center"
              disabled={creatingUser}
              onClick={() => setAddMemberOpen(false)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              className="w-full sm:w-auto justify-center"
              loading={creatingUser}
              onClick={() => {
                const form = document.getElementById(
                  "create-member-form"
                ) as HTMLFormElement | null;
                form?.requestSubmit();
              }}
            >
              Buat Akun
            </Button>
          </div>
        }
      >
        <form
          id="create-member-form"
          autoComplete="off"
          onSubmit={handleCreateTeamUser}
          className="space-y-3.5"
        >
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Nama Lengkap *
            </label>
            <Input
              required
              name="hr_member_name"
              autoComplete="off"
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              placeholder="Contoh: Budi Santoso"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Email Login *
            </label>
            <Input
              type="email"
              required
              name="hr_member_email"
              autoComplete="off"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="budi@perusahaan.com"
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-zinc-700">
                Kata Sandi Awal *
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNewPassword(generateStrongPassword());
                    setCopiedCreatePass(false);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-950"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Buat Acak</span>
                </button>
                {newPassword && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(newPassword);
                      setCopiedCreatePass(true);
                      setTimeout(() => setCopiedCreatePass(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-950"
                  >
                    {copiedCreatePass ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedCreatePass ? "Tersalin" : "Salin"}</span>
                  </button>
                )}
              </div>
            </div>
            <PasswordInput
              required
              minLength={8}
              name="hr_member_password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-700">
              Tingkatan Role
            </label>
            <Select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
            >
              <option value="recruiter">HR Staff</option>
              {canAssignTargetRole(
                currentUser.role,
                "admin",
                hasActiveSuperAdmin,
                { actorIsPrimarySuperAdmin }
              ) && <option value="admin">HR Admin</option>}
              {canAssignTargetRole(
                currentUser.role,
                "super_admin",
                hasActiveSuperAdmin,
                { actorIsPrimarySuperAdmin }
              ) && <option value="super_admin">Super Admin (IT)</option>}
            </Select>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-[11px] text-zinc-600 leading-relaxed">
              {newRole === "super_admin"
                ? "Super Admin (IT) memiliki kendali penuh atas seluruh akun tim termasuk HR Admin, reset sandi, paksa keluar sesi, ekspor log aktivitas, dan diagnostik penyimpanan sistem."
                : newRole === "admin"
                  ? "HR Admin memiliki akses penuh mengelola kandidat, lowongan, analitik, template WA, dan anggota HR Staff."
                  : "HR Staff dapat menyaring pelamar, mengubah tahap seleksi, menjadwalkan interview, serta mengelola syarat, QR, dan formulir lowongan."}
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={selfPassOpen}
        onClose={() => setSelfPassOpen(false)}
        maxWidthClass="max-w-md"
        title="Ganti Kata Sandi Akun Saya"
        subtitle={`Perbarui kata sandi login untuk ${currentUser.email}.`}
        footer={
          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 w-full sm:w-auto">
            <Button
              variant="secondary"
              className="w-full sm:w-auto justify-center"
              disabled={savingSelfPass}
              onClick={() => setSelfPassOpen(false)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              className="w-full sm:w-auto justify-center"
              loading={savingSelfPass}
              onClick={() => {
                const form = document.getElementById(
                  "self-pass-form"
                ) as HTMLFormElement | null;
                form?.requestSubmit();
              }}
            >
              Simpan Kata Sandi
            </Button>
          </div>
        }
      >
        <form
          id="self-pass-form"
          autoComplete="off"
          onSubmit={handleChangeOwnPassword}
          className="space-y-3.5"
        >
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Kata Sandi Baru *
            </label>
            <PasswordInput
              required
              minLength={8}
              autoComplete="new-password"
              value={selfPassNew}
              onChange={(e) => setSelfPassNew(e.target.value)}
              placeholder="Minimal 8 karakter"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Ulangi Kata Sandi Baru *
            </label>
            <PasswordInput
              required
              minLength={8}
              autoComplete="new-password"
              value={selfPassConfirm}
              onChange={(e) => setSelfPassConfirm(e.target.value)}
              placeholder="Ketik ulang kata sandi baru"
            />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        maxWidthClass="max-w-md"
        title="Reset Kata Sandi Anggota Tim"
        subtitle={
          resetTarget
            ? `Tetapkan kata sandi baru untuk ${
                resetTarget.full_name || resetTarget.email
              }.`
            : undefined
        }
        footer={
          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 w-full sm:w-auto">
            <Button
              variant="secondary"
              className="w-full sm:w-auto justify-center"
              disabled={savingResetPass}
              onClick={() => setResetTarget(null)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              className="w-full sm:w-auto justify-center"
              loading={savingResetPass}
              onClick={() => {
                const form = document.getElementById(
                  "reset-member-pass-form"
                ) as HTMLFormElement | null;
                form?.requestSubmit();
              }}
            >
              Reset Kata Sandi
            </Button>
          </div>
        }
      >
        <form
          id="reset-member-pass-form"
          autoComplete="off"
          onSubmit={handleAdminResetPassword}
          className="space-y-3.5"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-zinc-700">
                Kata Sandi Baru *
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setResetPassValue(generateStrongPassword());
                    setCopiedResetPass(false);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-950"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Buat Acak</span>
                </button>
                {resetPassValue && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(resetPassValue);
                      setCopiedResetPass(true);
                      setTimeout(() => setCopiedResetPass(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-950"
                  >
                    {copiedResetPass ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedResetPass ? "Tersalin" : "Salin"}</span>
                  </button>
                )}
              </div>
            </div>
            <PasswordInput
              required
              minLength={8}
              autoComplete="new-password"
              value={resetPassValue}
              onChange={(e) => setResetPassValue(e.target.value)}
              placeholder="Minimal 8 karakter atau klik Buat Acak"
            />
            <p className="text-[11px] text-zinc-500">
              Salin kata sandi baru ini sebelum menekan tombol Reset Kata Sandi
              lalu kirim ke anggota tim terkait.
            </p>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteMemberTarget)}
        onClose={() => {
          if (!deletingMember) setDeleteMemberTarget(null);
        }}
        maxWidthClass="max-w-md"
        title="Hapus Akun Anggota Permanen"
        subtitle={
          deleteMemberTarget
            ? `Akun ${deleteMemberTarget.full_name || deleteMemberTarget.email} (${deleteMemberTarget.email}) akan dihapus permanen dan tidak lagi bisa masuk ke portal.`
            : undefined
        }
        footer={
          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 w-full sm:w-auto">
            <Button
              variant="secondary"
              className="w-full sm:w-auto justify-center"
              disabled={deletingMember}
              onClick={() => setDeleteMemberTarget(null)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              className="w-full sm:w-auto justify-center"
              loading={deletingMember}
              onClick={handleDeleteMember}
            >
              Ya, Hapus Permanen
            </Button>
          </div>
        }
      >
        <div className="space-y-2 text-xs text-zinc-700 leading-relaxed">
          <p>
            Lowongan kerja, data pelamar, jadwal interview, dan catatan HR yang
            pernah dibuat tetap aman tersimpan di sistem.
          </p>
          <p className="text-zinc-500">
            Jika penonaktifan hanya bersifat sementara agar suatu saat akunnya
            bisa diaktifkan lagi, gunakan tombol <strong>Nonaktifkan</strong>.
          </p>
        </div>
      </Modal>

      {openMenu && (
        <div
          data-member-menu="popover"
          style={{ top: openMenu.top, right: openMenu.right }}
          className="fixed z-50 w-56 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg text-xs space-y-0.5"
        >
          <button
            type="button"
            onClick={() => {
              const target = openMenu.member;
              setOpenMenu(null);
              setEditNameValue(target.full_name || "");
              setEditNameTarget(target);
            }}
            className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 text-zinc-500" />
            <span>Edit Nama Lengkap</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const target = openMenu.member;
              setOpenMenu(null);
              setResetPassValue("");
              setCopiedResetPass(false);
              setResetTarget(target);
            }}
            className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5 text-zinc-500" />
            <span>Reset Kata Sandi</span>
          </button>
          {openMenu.member.role === "recruiter" && allJobs.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const target = openMenu.member;
                setOpenMenu(null);
                setAccessDraftIds(jobAccessByUser[target.id] || []);
                setAccessTarget(target);
              }}
              className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
            >
              <Briefcase className="h-3.5 w-3.5 text-zinc-500" />
              <span>Atur Akses Lowongan</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const target = openMenu.member;
              setOpenMenu(null);
              setConfirmCritical({ member: target, type: "force_logout" });
            }}
            className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5 text-zinc-500" />
            <span>Paksa Keluar Sesi</span>
          </button>
          <div className="my-1 border-t border-zinc-100" />
          <button
            type="button"
            onClick={() => {
              const target = openMenu.member;
              setOpenMenu(null);
              if (target.is_active) {
                setConfirmCritical({ member: target, type: "deactivate" });
              } else {
                void updateMember(target.id, { is_active: true });
              }
            }}
            className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition cursor-pointer"
          >
            <Shield className="h-3.5 w-3.5 text-zinc-500" />
            <span>
              {openMenu.member.is_active ? "Nonaktifkan Akun" : "Aktifkan Kembali"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              const target = openMenu.member;
              setOpenMenu(null);
              setDeleteMemberTarget(target);
            }}
            className="w-full rounded-lg px-2.5 py-2 text-left flex items-center gap-2.5 text-rose-600 hover:bg-rose-50 transition cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Hapus Permanen</span>
          </button>
        </div>
      )}

      <Modal
        open={Boolean(mobileActionTarget)}
        onClose={() => setMobileActionTarget(null)}
        maxWidthClass="max-w-sm"
        title={
          mobileActionTarget
            ? mobileActionTarget.full_name || mobileActionTarget.email
            : "Kelola Akun"
        }
        subtitle={mobileActionTarget?.email}
      >
        {mobileActionTarget && (
          <div className="space-y-2">
            <Button
              variant="secondary"
              className="w-full min-h-[44px] justify-start"
              onClick={() => {
                const target = mobileActionTarget;
                setMobileActionTarget(null);
                setEditNameValue(target.full_name || "");
                setEditNameTarget(target);
              }}
            >
              <Pencil className="h-4 w-4" />
              <span>Edit Nama Lengkap</span>
            </Button>
            <Button
              variant="secondary"
              className="w-full min-h-[44px] justify-start"
              onClick={() => {
                const target = mobileActionTarget;
                setMobileActionTarget(null);
                setResetPassValue("");
                setCopiedResetPass(false);
                setResetTarget(target);
              }}
            >
              <KeyRound className="h-4 w-4" />
              <span>Reset Kata Sandi</span>
            </Button>
            {mobileActionTarget.role === "recruiter" && allJobs.length > 0 && (
              <Button
                variant="secondary"
                className="w-full min-h-[44px] justify-start"
                onClick={() => {
                  const target = mobileActionTarget;
                  setMobileActionTarget(null);
                  setAccessDraftIds(jobAccessByUser[target.id] || []);
                  setAccessTarget(target);
                }}
              >
                <Briefcase className="h-4 w-4" />
                <span>Atur Akses Lowongan</span>
              </Button>
            )}
            <Button
              variant="secondary"
              className="w-full min-h-[44px] justify-start"
              onClick={() => {
                const target = mobileActionTarget;
                setMobileActionTarget(null);
                setConfirmCritical({ member: target, type: "force_logout" });
              }}
            >
              <LogOut className="h-4 w-4" />
              <span>Paksa Keluar Sesi</span>
            </Button>
            <Button
              variant="secondary"
              className="w-full min-h-[44px] justify-start"
              onClick={() => {
                const target = mobileActionTarget;
                setMobileActionTarget(null);
                if (target.is_active) {
                  setConfirmCritical({ member: target, type: "deactivate" });
                } else {
                  void updateMember(target.id, { is_active: true });
                }
              }}
            >
              <Shield className="h-4 w-4" />
              <span>
                {mobileActionTarget.is_active
                  ? "Nonaktifkan Akun"
                  : "Aktifkan Kembali"}
              </span>
            </Button>
            <Button
              variant="destructive-outline"
              className="w-full min-h-[44px] justify-start"
              onClick={() => {
                const target = mobileActionTarget;
                setMobileActionTarget(null);
                setDeleteMemberTarget(target);
              }}
            >
              <Trash2 className="h-4 w-4" />
              <span>Hapus Permanen</span>
            </Button>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(editNameTarget)}
        onClose={() => {
          if (!savingName) setEditNameTarget(null);
        }}
        maxWidthClass="max-w-md"
        title="Edit Nama Anggota Tim"
        subtitle={editNameTarget?.email}
        footer={
          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 w-full sm:w-auto">
            <Button
              variant="secondary"
              className="w-full sm:w-auto justify-center"
              disabled={savingName}
              onClick={() => setEditNameTarget(null)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              className="w-full sm:w-auto justify-center"
              loading={savingName}
              onClick={() => {
                const form = document.getElementById(
                  "edit-member-name-form"
                ) as HTMLFormElement | null;
                form?.requestSubmit();
              }}
            >
              Simpan Nama
            </Button>
          </div>
        }
      >
        <form
          id="edit-member-name-form"
          onSubmit={handleSaveEditName}
          className="space-y-3"
        >
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Nama Lengkap *
            </label>
            <Input
              required
              minLength={2}
              value={editNameValue}
              onChange={(e) => setEditNameValue(e.target.value)}
              placeholder="Nama lengkap anggota"
            />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(accessTarget)}
        onClose={() => {
          if (!savingAccess) setAccessTarget(null);
        }}
        maxWidthClass="max-w-md"
        title="Atur Akses Lowongan HR Staff"
        subtitle={
          accessTarget
            ? `Pilih lowongan yang boleh diakses oleh ${
                accessTarget.full_name || accessTarget.email
              }. Jika tidak ada yang dicentang, staf tetap dapat melihat semua lowongan.`
            : undefined
        }
        footer={
          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 w-full sm:w-auto">
            <Button
              variant="secondary"
              className="w-full sm:w-auto justify-center"
              disabled={savingAccess}
              onClick={() => setAccessTarget(null)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              className="w-full sm:w-auto justify-center"
              loading={savingAccess}
              onClick={() => void handleSaveJobAccess()}
            >
              Simpan Akses
            </Button>
          </div>
        }
      >
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {allJobs.map((jobItem) => {
            const checked = accessDraftIds.includes(jobItem.id);
            return (
              <label
                key={jobItem.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 px-3 py-2.5 text-xs hover:bg-zinc-50 cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      setAccessDraftIds((prev) =>
                        e.target.checked
                          ? [...prev, jobItem.id]
                          : prev.filter((id) => id !== jobItem.id)
                      );
                    }}
                    className="rounded accent-zinc-900"
                  />
                  <span className="font-medium text-zinc-900 truncate">
                    {jobItem.title}
                  </span>
                </div>
                <span className="text-[11px] text-zinc-400 shrink-0">
                  {jobItem.status === "active"
                    ? "Aktif"
                    : jobItem.status === "closed"
                      ? "Ditutup"
                      : "Draf"}
                </span>
              </label>
            );
          })}
        </div>
      </Modal>

      <Modal
        open={Boolean(confirmCritical)}
        onClose={() => {
          if (!runningCritical) setConfirmCritical(null);
        }}
        maxWidthClass="max-w-md"
        title={
          confirmCritical?.type === "force_logout"
            ? "Paksa Keluar Semua Sesi"
            : "Nonaktifkan Akun Anggota"
        }
        subtitle={
          confirmCritical
            ? confirmCritical.type === "force_logout"
              ? `Semua sesi browser dan token ekstensi milik ${
                  confirmCritical.member.full_name ||
                  confirmCritical.member.email
                } akan segera dihentikan.`
              : `Akun ${
                  confirmCritical.member.full_name ||
                  confirmCritical.member.email
                } tidak akan bisa masuk ke portal hingga Anda mengaktifkannya kembali.`
            : undefined
        }
        footer={
          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 w-full sm:w-auto">
            <Button
              variant="secondary"
              className="w-full sm:w-auto justify-center"
              disabled={runningCritical}
              onClick={() => setConfirmCritical(null)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              className="w-full sm:w-auto justify-center"
              loading={runningCritical}
              onClick={() => void handleConfirmCriticalAction()}
            >
              {confirmCritical?.type === "force_logout"
                ? "Ya, Paksa Keluar"
                : "Ya, Nonaktifkan"}
            </Button>
          </div>
        }
      >
        <p className="text-xs text-zinc-600 leading-relaxed">
          {confirmCritical?.type === "force_logout"
            ? "Pengguna harus memasukkan ulang email dan kata sandi pada perangkat mereka."
            : "Seluruh data lowongan, pelamar, dan catatan HR yang pernah dibuat oleh akun ini tetap tersimpan aman."}
        </p>
      </Modal>
    </div>
  );
}
