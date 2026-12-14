import { APP_BRAND } from "./app-config";
import { TIMEZONE_CONFIG, type TimezoneCode } from "./wa-templates";

export interface ParsedInterviewSchedule {
  date: string;
  time: string;
  location: string;
  startIso: string;
  slotKey: string;
}

export type InterviewConfirmationStatus =
  | "pending"
  | "confirmed"
  | "reschedule"
  | "no_show";

export function formatInterviewConfirmationNote(
  status: Exclude<InterviewConfirmationStatus, "pending">
): string {
  if (status === "confirmed") return "[Konfirmasi Interview] Status: Hadir";
  if (status === "reschedule") {
    return "[Konfirmasi Interview] Status: Reschedule";
  }
  return "[Konfirmasi Interview] Status: Tidak Hadir";
}

export function parseInterviewConfirmationNote(
  note: string
): InterviewConfirmationStatus | null {
  if (!note || !note.includes("[Konfirmasi Interview]")) return null;
  const match = note.match(/\[Konfirmasi Interview\]\s*Status:\s*([^\n·]+)/i);
  if (!match) return null;
  const raw = match[1].trim().toLowerCase();
  if (raw.includes("tidak hadir")) return "no_show";
  if (raw.includes("reschedule")) return "reschedule";
  if (raw.includes("hadir")) return "confirmed";
  return null;
}

export function formatInterviewScheduleNote(
  date: string,
  time: string,
  location: string
): string {
  return `[Jadwal Interview] Tanggal: ${date} · Jam: ${
    time.trim() || "Fleksibel"
  } · Lokasi: ${location.trim() || "Kantor"}`;
}

export function formatInterviewCancelledNote(reason?: string): string {
  const clean = (reason || "").trim();
  return clean
    ? `[Jadwal Interview] Dibatalkan · Alasan: ${clean}`
    : "[Jadwal Interview] Dibatalkan";
}

export function isInterviewCancelledNote(note: string): boolean {
  return Boolean(note && /\[Jadwal Interview\]\s*Dibatalkan/i.test(note));
}

export function parseInterviewScheduleNote(
  note: string,
  timezone: TimezoneCode = "WITA"
): ParsedInterviewSchedule | null {
  if (!note || !note.includes("[Jadwal Interview]")) return null;
  const dateMatch = note.match(/Tanggal:\s*(\d{4}-\d{2}-\d{2})/i);
  if (!dateMatch) return null;
  const date = dateMatch[1];

  const timeMatch = note.match(/Jam:\s*([^·\n]+)/i);
  const rawTime = timeMatch ? timeMatch[1].trim() : "09:00";
  const hhmmMatch = rawTime.match(/(\d{1,2})[:.](\d{2})/);
  const hh = hhmmMatch ? hhmmMatch[1].padStart(2, "0") : "09";
  const mm = hhmmMatch ? hhmmMatch[2] : "00";
  const normalizedTime = hhmmMatch ? `${hh}:${mm}` : rawTime;

  const locMatch = note.match(/Lokasi:\s*([^\n]+)/i);
  const location = locMatch ? locMatch[1].trim() : "Kantor";

  const offset = TIMEZONE_CONFIG[timezone]?.offset || "+08:00";
  const startIso = `${date}T${hh}:${mm}:00${offset}`;
  const slotKey = `${date}|${hh}:${mm}`;

  return {
    date,
    time: normalizedTime,
    location,
    startIso,
    slotKey,
  };
}

function toCompactUtcStamp(isoWithOffset: string, addMinutes = 0): string {
  const base = new Date(isoWithOffset);
  if (Number.isNaN(base.getTime())) {
    return "";
  }
  const shifted = new Date(base.getTime() + addMinutes * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${shifted.getUTCFullYear()}` +
    `${pad(shifted.getUTCMonth() + 1)}` +
    `${pad(shifted.getUTCDate())}T` +
    `${pad(shifted.getUTCHours())}` +
    `${pad(shifted.getUTCMinutes())}` +
    `${pad(shifted.getUTCSeconds())}Z`
  );
}

export function buildGoogleCalendarUrl(input: {
  candidateName: string;
  jobTitle: string;
  date: string;
  time: string;
  location: string;
  phone?: string;
  email?: string;
  timezone?: TimezoneCode;
  durationMinutes?: number;
}): string {
  const tz = TIMEZONE_CONFIG[input.timezone || "WITA"] || TIMEZONE_CONFIG.WITA;
  const hhmmMatch = (input.time || "09:00").match(/(\d{1,2})[:.](\d{2})/);
  const hh = hhmmMatch ? hhmmMatch[1].padStart(2, "0") : "09";
  const mm = hhmmMatch ? hhmmMatch[2] : "00";
  const durationMinutes =
    typeof input.durationMinutes === "number" && input.durationMinutes > 0
      ? Math.round(input.durationMinutes)
      : 60;
  const startIso = `${input.date}T${hh}:${mm}:00${tz.offset}`;
  const startStamp = toCompactUtcStamp(startIso, 0);
  const endStamp = toCompactUtcStamp(startIso, durationMinutes);

  const detailsParts = [
    `Kandidat: ${input.candidateName}`,
    `Posisi: ${input.jobTitle}`,
  ];
  if (input.phone) detailsParts.push(`WhatsApp: ${input.phone}`);
  if (input.email) detailsParts.push(`Email: ${input.email}`);

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Interview: ${input.candidateName} (${input.jobTitle})`,
    dates: startStamp && endStamp ? `${startStamp}/${endStamp}` : `${input.date.replace(/-/g, "")}/${input.date.replace(/-/g, "")}`,
    details: detailsParts.join("\n"),
    location: input.location.trim() || "Google Meet / Kantor",
    ctz: tz.iana,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildIcsContent(input: {
  candidateName: string;
  jobTitle: string;
  date: string;
  time: string;
  location: string;
  phone?: string;
  email?: string;
  timezone?: TimezoneCode;
  durationMinutes?: number;
  appName?: string;
  calendarDomain?: string;
}): string {
  const tz = TIMEZONE_CONFIG[input.timezone || "WITA"] || TIMEZONE_CONFIG.WITA;
  const hhmmMatch = (input.time || "09:00").match(/(\d{1,2})[:.](\d{2})/);
  const hh = hhmmMatch ? hhmmMatch[1].padStart(2, "0") : "09";
  const mm = hhmmMatch ? hhmmMatch[2] : "00";
  const durationMinutes =
    typeof input.durationMinutes === "number" && input.durationMinutes > 0
      ? Math.round(input.durationMinutes)
      : 60;
  const cleanDomain = (input.calendarDomain || APP_BRAND.calendarDomain).trim() || "cvreviewer.local";
  const cleanAppName =
    (input.appName || APP_BRAND.name).replace(/[\r\n/]+/g, " ").trim() ||
    "CV Reviewer";
  const startIso = `${input.date}T${hh}:${mm}:00${tz.offset}`;
  const dtStart = toCompactUtcStamp(startIso, 0);
  const dtEnd = toCompactUtcStamp(startIso, durationMinutes);
  const dtStamp = toCompactUtcStamp(new Date().toISOString(), 0);
  const uid = `cvr-${input.date}-${hh}${mm}-${input.candidateName
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 16)}@${cleanDomain}`;

  const desc = [
    `Kandidat: ${input.candidateName}`,
    `Posisi: ${input.jobTitle}`,
    input.phone ? `WhatsApp: ${input.phone}` : "",
    input.email ? `Email: ${input.email}` : "",
  ]
    .filter(Boolean)
    .join("\\n");

  const escapeIcs = (val: string) =>
    val.replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID://${cleanAppName}//Interview Scheduler//ID`,
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcs(`Interview: ${input.candidateName} (${input.jobTitle})`)}`,
    `LOCATION:${escapeIcs(input.location.trim() || "Google Meet / Kantor")}`,
    `DESCRIPTION:${desc}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
