export type WaTemplateKey = "interview" | "test" | "reminder" | "reject";
export type WaLaunchMode = "app" | "web";
export type TimezoneCode = "WIB" | "WITA" | "WIT";

export interface WorkspaceWaSettings {
  company_name: string;
  default_location: string;
  timezone: TimezoneCode;
  templates: Record<WaTemplateKey, string>;
}

export const WA_SETTINGS_PRESET_NAME = "__system_wa_settings";

export const TIMEZONE_CONFIG: Record<
  TimezoneCode,
  { offset: string; iana: string; label: string }
> = {
  WIB: {
    offset: "+07:00",
    iana: "Asia/Jakarta",
    label: "WIB (Jakarta, Sumatera, Jawa, Kalbar/Kalteng)",
  },
  WITA: {
    offset: "+08:00",
    iana: "Asia/Makassar",
    label: "WITA (Makassar, Bali, Kaltim/Kalsel/Kaltara, Sulawesi)",
  },
  WIT: {
    offset: "+09:00",
    iana: "Asia/Jayapura",
    label: "WIT (Maluku, Papua)",
  },
};

export const DEFAULT_WA_SETTINGS: WorkspaceWaSettings = {
  company_name: "Tim HR Perusahaan",
  default_location: "Google Meet / Kantor",
  timezone: "WITA",
  templates: {
    interview:
      "Halo {nama}, kami dari {perusahaan} mengundang Anda untuk mengikuti tahap interview posisi {posisi} pada {tanggal}, {jam} bertempat di {lokasi}. Mohon konfirmasi kesediaan Anda. Terima kasih.",
    test:
      "Halo {nama}, kami dari {perusahaan} mengundang Anda mengikuti tahap Tes Praktik posisi {posisi} pada {tanggal}, {jam} ({lokasi}). Mohon konfirmasi kehadiran Anda. Terima kasih.",
    reminder:
      "Halo {nama}, sekadar mengingatkan jadwal interview posisi {posisi} bersama {perusahaan} pada {tanggal}, {jam} bertempat di {lokasi}. Sampai bertemu sesuai jadwal. Terima kasih.",
    reject:
      "Halo {nama}, terima kasih telah melamar posisi {posisi} di {perusahaan}. Saat ini profil Anda belum sesuai dengan kebutuhan posisi tersebut, namun data Anda kami simpan untuk peluang berikutnya. Sukses selalu.",
  },
};

export function normalizeWaSettings(raw: unknown): WorkspaceWaSettings {
  const obj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const tzRaw = typeof obj.timezone === "string" ? obj.timezone : "WITA";
  const timezone: TimezoneCode =
    tzRaw === "WIB" || tzRaw === "WITA" || tzRaw === "WIT" ? tzRaw : "WITA";

  const tplObj =
    obj.templates && typeof obj.templates === "object"
      ? (obj.templates as Record<string, unknown>)
      : {};

  const pickTpl = (key: WaTemplateKey) => {
    const val = tplObj[key];
    return typeof val === "string" && val.trim().length > 0
      ? val.trim()
      : DEFAULT_WA_SETTINGS.templates[key];
  };

  return {
    company_name:
      typeof obj.company_name === "string" && obj.company_name.trim()
        ? obj.company_name.trim()
        : DEFAULT_WA_SETTINGS.company_name,
    default_location:
      typeof obj.default_location === "string" && obj.default_location.trim()
        ? obj.default_location.trim()
        : DEFAULT_WA_SETTINGS.default_location,
    timezone,
    templates: {
      interview: pickTpl("interview"),
      test: pickTpl("test"),
      reminder: pickTpl("reminder"),
      reject: pickTpl("reject"),
    },
  };
}

export function buildWhatsAppUrl(
  cleanedPhone: string,
  message: string,
  mode: WaLaunchMode
): string {
  const encoded = encodeURIComponent(message);
  if (mode === "web") {
    return `https://web.whatsapp.com/send?phone=${cleanedPhone}&text=${encoded}`;
  }
  return `https://api.whatsapp.com/send?phone=${cleanedPhone}&text=${encoded}`;
}

export function formatIndonesianDateLabel(dateStr?: string): string {
  if (!dateStr) return "besok";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function renderWaTemplate(
  settings: WorkspaceWaSettings,
  key: WaTemplateKey,
  vars: {
    nama: string;
    posisi: string;
    dateStr?: string;
    timeStr?: string;
    locationStr?: string;
  }
): string {
  const template = settings.templates[key] || DEFAULT_WA_SETTINGS.templates[key];
  const tanggal = formatIndonesianDateLabel(vars.dateStr);
  const jamAngka = (vars.timeStr || "").trim() || "10.00";
  const zona = settings.timezone || "WITA";
  const jam = `pukul ${jamAngka} ${zona}`;
  const lokasi =
    (vars.locationStr || "").trim() || settings.default_location || "Kantor";
  const perusahaan = settings.company_name || DEFAULT_WA_SETTINGS.company_name;

  return template
    .replace(/\{nama\}/gi, vars.nama || "Kandidat")
    .replace(/\{posisi\}/gi, vars.posisi || "Posisi Tersedia")
    .replace(/\{tanggal\}/gi, tanggal)
    .replace(/\{jam\}/gi, jam)
    .replace(/\{zona_waktu\}/gi, zona)
    .replace(/\{lokasi\}/gi, lokasi)
    .replace(/\{perusahaan\}/gi, perusahaan)
    .replace(/\s{2,}/g, " ")
    .trim();
}
