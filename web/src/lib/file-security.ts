import type { SupportedCvExt } from "@/lib/normalize";

export interface DocumentSecurityScanResult {
  ok: boolean;
  reason?: string;
}

const PDF_FORBIDDEN_DIRECT_MARKERS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\/JavaScript\b/i, label: "skrip JavaScript tersemat" },
  { pattern: /\/JS\b/, label: "eksekusi skrip JS tersemat" },
  { pattern: /\/Launch\b/i, label: "perintah Launch program eksternal" },
  { pattern: /\/EmbeddedFile\b/i, label: "lampiran berkas tersemat" },
  { pattern: /\/RichMedia\b/i, label: "konten aktif RichMedia" },
  { pattern: /\/XFA\b/, label: "formulir aktif XFA" },
];

const PDF_ACTIVE_ACTION_PATTERN = /\/(AA|OpenAction)\b/;
const PDF_DANGEROUS_TRIGGER_PATTERN = /\/(JS|JavaScript|Launch|URI|GoToR|SubmitForm|ImportData)\b/;

const DOCX_MAX_ENTRIES = 500;
const DOCX_MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;

const DOCX_DANGEROUS_EXTENSIONS = [
  ".exe",
  ".bat",
  ".cmd",
  ".ps1",
  ".vbs",
  ".vbe",
  ".js",
  ".jse",
  ".msc",
  ".scr",
  ".hta",
  ".dll",
  ".com",
  ".msi",
  ".pif",
  ".jar",
];

function scanPdfBuffer(buffer: Buffer): DocumentSecurityScanResult {
  const ascii = buffer.toString("latin1");

  if (!ascii.includes("%PDF-")) {
    return { ok: false, reason: "Struktur header PDF tidak valid." };
  }

  for (const marker of PDF_FORBIDDEN_DIRECT_MARKERS) {
    if (marker.pattern.test(ascii)) {
      return {
        ok: false,
        reason: `File PDF ditolak karena mengandung ${marker.label}.`,
      };
    }
  }

  if (PDF_ACTIVE_ACTION_PATTERN.test(ascii) && PDF_DANGEROUS_TRIGGER_PATTERN.test(ascii)) {
    return {
      ok: false,
      reason: "File PDF ditolak karena mengandung aksi otomatis atau tautan terpicu saat dibuka.",
    };
  }

  return { ok: true };
}

function findZipEocdOffset(buffer: Buffer): number {
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      return i;
    }
  }
  return -1;
}

function validateZipEntryName(entryName: string): string | null {
  const normalized = entryName.replace(/\\/g, "/");
  if (
    normalized.includes("..") ||
    normalized.startsWith("/") ||
    /^[a-zA-Z]:/.test(normalized)
  ) {
    return "File DOCX ditolak karena jalur direktori arsip tidak aman.";
  }

  const lower = normalized.toLowerCase();
  if (
    lower.endsWith("vbaproject.bin") ||
    lower.endsWith("vbadata.xml") ||
    lower.includes("/activex/")
  ) {
    return "File DOCX ditolak karena mengandung makro atau kontrol ActiveX.";
  }

  for (const ext of DOCX_DANGEROUS_EXTENSIONS) {
    if (lower.endsWith(ext)) {
      return `File DOCX ditolak karena berisi berkas berbahaya (${ext}).`;
    }
  }

  return null;
}

function scanDocxBuffer(buffer: Buffer): DocumentSecurityScanResult {
  const eocdOffset = findZipEocdOffset(buffer);
  if (eocdOffset === -1) {
    return { ok: false, reason: "Struktur arsip DOCX rusak atau tidak valid." };
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0 || totalEntries > DOCX_MAX_ENTRIES) {
    return {
      ok: false,
      reason: "File DOCX ditolak karena jumlah entri di dalam dokumen tidak wajar.",
    };
  }

  if (
    centralDirOffset + centralDirSize > buffer.length ||
    centralDirOffset > eocdOffset
  ) {
    return { ok: false, reason: "Struktur direktori DOCX tidak valid." };
  }

  let offset = centralDirOffset;
  let parsedEntries = 0;
  let totalUncompressedBytes = 0;

  while (offset + 46 <= centralDirOffset + centralDirSize && parsedEntries < totalEntries) {
    if (
      buffer[offset] !== 0x50 ||
      buffer[offset + 1] !== 0x4b ||
      buffer[offset + 2] !== 0x01 ||
      buffer[offset + 3] !== 0x02
    ) {
      return { ok: false, reason: "Struktur entri DOCX rusak atau dimodifikasi." };
    }

    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);

    const headerEnd = offset + 46 + nameLen + extraLen + commentLen;
    if (headerEnd > centralDirOffset + centralDirSize) {
      return { ok: false, reason: "Panjang header entri DOCX melebihi batas arsip." };
    }

    totalUncompressedBytes += uncompressedSize;
    if (
      totalUncompressedBytes > DOCX_MAX_UNCOMPRESSED_BYTES ||
      (compressedSize > 0 && uncompressedSize / compressedSize > 100)
    ) {
      return {
        ok: false,
        reason: "File DOCX ditolak karena rasio atau ukuran ekstraksi tidak aman.",
      };
    }

    const entryName = buffer.toString("utf8", offset + 46, offset + 46 + nameLen);
    const nameError = validateZipEntryName(entryName);
    if (nameError) {
      return { ok: false, reason: nameError };
    }

    parsedEntries++;
    offset = headerEnd;
  }

  if (parsedEntries !== totalEntries) {
    return { ok: false, reason: "Jumlah entri DOCX tidak konsisten." };
  }

  return { ok: true };
}

export function scanDocumentSecurity(
  buffer: Buffer,
  ext: SupportedCvExt,
): DocumentSecurityScanResult {
  if (!buffer || buffer.length === 0) {
    return { ok: false, reason: "File kosong tidak dapat diproses." };
  }

  if (ext === "pdf") {
    return scanPdfBuffer(buffer);
  }

  if (ext === "docx") {
    return scanDocxBuffer(buffer);
  }

  return { ok: true };
}
