"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  HardDrive,
  KeyRound,
  MessageCircle,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  UserPlus,
} from "lucide-react";
import { AnalyticsClient } from "@/components/analytics/AnalyticsClient";
import { Button } from "@/components/ui/Button";
import { Input, PasswordInput, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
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

export function SettingsClient({
  currentUser,
  initialTokens,
  initialTeam,
  initialWaSettings = DEFAULT_WA_SETTINGS,
  initialTab,
  analyticsJobs = [],
  analyticsCandidates = [],
}: {
  currentUser: Profile;
  initialTokens: TokenRow[];
  initialTeam: Profile[];
  initialWaSettings?: WorkspaceWaSettings;
  initialTab?: string;
  analyticsJobs?: JobRecord[];
  analyticsCandidates?: CandidateRecord[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [tab, setTab] = React.useState<SettingsTab>(() =>
    resolveInitialTab(initialTab, currentUser.role === "admin")
  );

  React.useEffect(() => {
    setTab(resolveInitialTab(initialTab, currentUser.role === "admin"));
  }, [initialTab, currentUser.role]);

  const [tokens, setTokens] = React.useState<TokenRow[]>(initialTokens);

  const [team, setTeam] = React.useState<Profile[]>(initialTeam);
  const [addMemberOpen, setAddMemberOpen] = React.useState(false);
  const [newFullName, setNewFullName] = React.useState("");
  const [newEmail, setNewEmail] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [newRole, setNewRole] = React.useState<UserRole>("recruiter");
  const [creatingUser, setCreatingUser] = React.useState(false);

  const [selfPassOpen, setSelfPassOpen] = React.useState(false);
  const [selfPassNew, setSelfPassNew] = React.useState("");
  const [selfPassConfirm, setSelfPassConfirm] = React.useState("");
  const [savingSelfPass, setSavingSelfPass] = React.useState(false);

  const [resetTarget, setResetTarget] = React.useState<Profile | null>(null);
  const [resetPassValue, setResetPassValue] = React.useState("");
  const [savingResetPass, setSavingResetPass] = React.useState(false);
  const [updatingMemberId, setUpdatingMemberId] = React.useState<string | null>(
    null
  );
  const [deleteMemberTarget, setDeleteMemberTarget] =
    React.useState<Profile | null>(null);
  const [deletingMember, setDeletingMember] = React.useState(false);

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
  const [roleFilter, setRoleFilter] = React.useState<"all" | "admin" | "recruiter">("all");
  const [logQuery, setLogQuery] = React.useState("");
  const [logPage, setLogPage] = React.useState(1);

  const [cleanableCount, setCleanableCount] = React.useState<number | null>(
    null
  );
  const [cleaningStorage, setCleaningStorage] = React.useState(false);

  const [waSettings, setWaSettings] =
    React.useState<WorkspaceWaSettings>(initialWaSettings);
  const [savingWa, setSavingWa] = React.useState(false);

  React.useEffect(() => {
    setWaSettings(initialWaSettings);
  }, [initialWaSettings]);

  React.useEffect(() => {
    if (tab === "activity" && currentUser.role === "admin") {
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
    if (tab === "storage" && currentUser.role === "admin") {
      fetch("/api/storage/cleanup")
        .then((r) => r.json())
        .then((d) => setCleanableCount(d.cleanableCount ?? 0))
        .catch(() => {});
    }
  }, [tab, actorFilter, roleFilter, currentUser.role]);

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
    patch: { role?: UserRole; is_active?: boolean }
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
        patch.role !== undefined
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
      showToast("Template WhatsApp & zona waktu disimpan.", "success");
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
      label: "Template WA",
      icon: MessageCircle,
      adminOnly: true,
    },
    {
      key: "storage",
      label: "Penyimpanan PDF",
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
          Kelola tim HR, laporan rekrutmen, riwayat aktivitas, Perangkat Chrome,
          template WA, dan penyimpanan file PDF.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 sm:gap-1 sm:border-b sm:border-zinc-200">
        {tabs
          .filter((t) => !t.adminOnly || currentUser.role === "admin")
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

      {tab === "analytics" && currentUser.role === "admin" && (
        <AnalyticsClient
          jobs={analyticsJobs}
          candidates={analyticsCandidates}
          embedded
        />
      )}

      {tab === "team" && (
        <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/70">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-zinc-700" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Anggota Tim HR ({team.length})
              </h2>
            </div>

            {currentUser.role === "admin" && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setNewFullName("");
                  setNewEmail("");
                  setNewPassword("");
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
            {team.map((m) => {
              const display = m.full_name || m.email;
              const roleLabel = m.role === "admin" ? "HR Admin" : "HR Staff";
              return (
                <div key={m.id} className="p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-3">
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
                          {!m.is_active && (
                            <span className="rounded-md bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                              Nonaktif
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate">
                          {m.email}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-zinc-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] font-medium text-zinc-500">
                        Role Akses
                      </span>
                      {currentUser.role === "admin" && m.id !== currentUser.id ? (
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
                            <option value="admin">HR Admin</option>
                            <option value="recruiter">HR Staff</option>
                          </Select>
                        </div>
                      ) : (
                        <span className="w-40 h-8 inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-700">
                          {roleLabel}
                        </span>
                      )}
                    </div>

                    {m.id === currentUser.id ? (
                      <Button
                        variant="secondary"
                        size="md"
                        className="w-full justify-center"
                        onClick={() => {
                          setSelfPassNew("");
                          setSelfPassConfirm("");
                          setSelfPassOpen(true);
                        }}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Ganti Sandi</span>
                      </Button>
                    ) : currentUser.role === "admin" ? (
                      <div className="grid grid-cols-[1fr_1fr_40px] items-center gap-2">
                        <Button
                          variant="secondary"
                          size="md"
                          className="w-full justify-center"
                          disabled={updatingMemberId === m.id}
                          onClick={() => {
                            setResetPassValue("");
                            setResetTarget(m);
                          }}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>Reset Sandi</span>
                        </Button>
                        <Button
                          variant={
                            m.is_active ? "destructive-outline" : "secondary"
                          }
                          size="md"
                          className="w-full justify-center"
                          loading={updatingMemberId === m.id}
                          onClick={() =>
                            void updateMember(m.id, {
                              is_active: !m.is_active,
                            })
                          }
                        >
                          {m.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-9 w-10 border border-zinc-200 text-zinc-500 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200"
                          aria-label={`Hapus permanen ${display}`}
                          title="Hapus akun permanen"
                          disabled={updatingMemberId === m.id}
                          onClick={() => setDeleteMemberTarget(m)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : null}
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
                  <th className="py-2.5 px-4 w-44">Role</th>
                  <th className="py-2.5 px-5 w-[312px] text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {team.map((m) => {
                  const display = m.full_name || m.email;
                  const roleLabel =
                    m.role === "admin" ? "HR Admin" : "HR Staff";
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
                              {!m.is_active && (
                                <span className="rounded-md bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                                  Nonaktif
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-500 truncate">
                              {m.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {currentUser.role === "admin" &&
                        m.id !== currentUser.id ? (
                          <div className="w-36">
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
                              <option value="admin">HR Admin</option>
                              <option value="recruiter">HR Staff</option>
                            </Select>
                          </div>
                        ) : (
                          <span className="w-36 h-8 inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-700">
                            {roleLabel}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {currentUser.role === "admin" ? (
                          <div className="inline-grid grid-cols-[120px_108px_32px] items-center gap-2">
                            {m.id === currentUser.id ? (
                              <>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="w-full justify-center"
                                  onClick={() => {
                                    setSelfPassNew("");
                                    setSelfPassConfirm("");
                                    setSelfPassOpen(true);
                                  }}
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>Ganti Sandi</span>
                                </Button>
                                <span aria-hidden="true" />
                                <span aria-hidden="true" />
                              </>
                            ) : (
                              <>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="w-full justify-center"
                                  disabled={updatingMemberId === m.id}
                                  onClick={() => {
                                    setResetPassValue("");
                                    setResetTarget(m);
                                  }}
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  <span>Reset Sandi</span>
                                </Button>
                                <Button
                                  variant={
                                    m.is_active
                                      ? "destructive-outline"
                                      : "secondary"
                                  }
                                  size="sm"
                                  className="w-full justify-center"
                                  loading={updatingMemberId === m.id}
                                  onClick={() =>
                                    void updateMember(m.id, {
                                      is_active: !m.is_active,
                                    })
                                  }
                                >
                                  {m.is_active ? "Nonaktifkan" : "Aktifkan"}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 border border-zinc-200 text-zinc-500 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200"
                                  aria-label={`Hapus permanen ${display}`}
                                  title="Hapus akun permanen"
                                  disabled={updatingMemberId === m.id}
                                  onClick={() => setDeleteMemberTarget(m)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </>
                            )}
                          </div>
                        ) : m.id === currentUser.id ? (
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
                        ) : (
                          <span className="text-[11px] text-zinc-400">
                            Anggota tim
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

      {tab === "activity" && currentUser.role === "admin" && (
        <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-zinc-50/70">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-zinc-700" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Riwayat Aktivitas Tim HR ({filteredLogs.length})
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
              <div className="w-full sm:w-36">
                <Select
                  compact
                  aria-label="Filter role pelaku"
                  value={roleFilter}
                  onChange={(e) =>
                    setRoleFilter(
                      e.target.value as "all" | "admin" | "recruiter"
                    )
                  }
                >
                  <option value="all">Semua Role</option>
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
              <div className="relative col-span-2 sm:w-56">
                <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-2.5 pointer-events-none" />
                <Input
                  compact
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                  placeholder="Cari aktivitas..."
                  className="pl-8"
                />
              </div>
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
                          {log.actor_role === "admin"
                            ? "HR Admin"
                            : log.actor_role === "recruiter"
                              ? "HR Staff"
                              : log.actor_role}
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
                            {log.actor_role === "admin"
                              ? "HR Admin"
                              : log.actor_role === "recruiter"
                                ? "HR Staff"
                                : log.actor_role}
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
        const isAdmin = currentUser.role === "admin";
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
                    const ownerRoleLabel =
                      owner?.role === "admin" ? "HR Admin" : "HR Staff";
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
                          <Button
                            variant="destructive-outline"
                            size="sm"
                            onClick={() => void revokeToken(t.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Cabut</span>
                          </Button>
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

      {tab === "wa" && currentUser.role === "admin" && (
        <form
          onSubmit={saveWaSettings}
          className="rounded-xl border border-zinc-200 bg-white overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/70">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-zinc-700" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Template Pesan WhatsApp &amp; Zona Waktu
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
                <span>Simpan Template</span>
              </Button>
            </div>
          </div>

          <div className="p-5 space-y-5 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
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
            </div>

            <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600">
              <span className="font-semibold text-zinc-800 mr-1">
                Variabel otomatis:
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
                      timeStr: "10:00",
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </form>
      )}

      {tab === "storage" && currentUser.role === "admin" && (
        <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-zinc-700" />
            <h2 className="text-sm font-semibold text-zinc-900">
              Pembersihan File PDF Lama
            </h2>
          </div>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Agar kapasitas penyimpanan tetap hemat meski menampung ribuan
            pelamar, HR Admin dapat menghapus file PDF fisik dari kandidat yang
            berstatus <strong>Ditolak</strong> atau berada di lowongan yang
            sudah <strong>Ditutup</strong>. Seluruh data teks profil dan catatan
            HR tetap aman tersimpan di database.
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
            <label className="text-xs font-medium text-zinc-700">
              Kata Sandi Awal *
            </label>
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
              <option value="admin">HR Admin</option>
            </Select>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-[11px] text-zinc-600 leading-relaxed">
              {newRole === "admin"
                ? "HR Admin memiliki akses penuh untuk mengelola anggota tim, melihat laporan analitik, mengatur template WA, serta menghapus lowongan."
                : "HR Staff dapat menyaring pelamar, mengubah tahap seleksi, menjadwalkan interview, serta mengelola syarat, QR, dan formulir lowongan tanpa akses admin."}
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
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">
              Kata Sandi Baru *
            </label>
            <PasswordInput
              required
              minLength={8}
              autoComplete="new-password"
              value={resetPassValue}
              onChange={(e) => setResetPassValue(e.target.value)}
              placeholder="Minimal 8 karakter"
            />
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
    </div>
  );
}
