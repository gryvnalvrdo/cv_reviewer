import assert from "node:assert/strict";
import test from "node:test";
import {
  BLACKLIST_TAG,
  addBlacklistTag,
  formatBlacklistNote,
  getVisibleTalentTags,
  isCandidateBlacklisted,
  parseBlacklistNote,
  removeBlacklistTag,
} from "../blacklist";
import { scanDocumentSecurity } from "../file-security";
import {
  canAssignTargetRole,
  canManageTargetUser,
  formatRoleLabel,
  isAdminOrAbove,
  isHrRole,
  isSuperAdmin,
  normalizeUserRole,
  resolvePrimarySuperAdminId,
} from "../roles";

function buildSyntheticZip(
  entries: Array<{
    name: string;
    uncompressedSize?: number;
    compressedSize?: number;
  }>
): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const body = Buffer.from("xml-data", "utf8");
    const uncompressedSize = entry.uncompressedSize ?? body.length;
    const compressedSize = entry.compressedSize ?? body.length;

    const local = Buffer.alloc(30 + nameBuf.length + body.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(compressedSize, 18);
    local.writeUInt32LE(uncompressedSize, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    body.copy(local, 30 + nameBuf.length);
    localParts.push(local);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(compressedSize, 20);
    central.writeUInt32LE(uncompressedSize, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

test("role normalization and capability checks", () => {
  assert.equal(normalizeUserRole("super_admin"), "super_admin");
  assert.equal(normalizeUserRole("admin"), "admin");
  assert.equal(normalizeUserRole("recruiter"), "recruiter");
  assert.equal(normalizeUserRole("unknown"), "recruiter");

  assert.equal(isSuperAdmin("super_admin"), true);
  assert.equal(isSuperAdmin("admin"), false);

  assert.equal(isAdminOrAbove("super_admin"), true);
  assert.equal(isAdminOrAbove("admin"), true);
  assert.equal(isAdminOrAbove("recruiter"), false);

  assert.equal(isHrRole("super_admin"), true);
  assert.equal(isHrRole("admin"), true);
  assert.equal(isHrRole("recruiter"), true);
  assert.equal(isHrRole("guest"), false);

  assert.equal(formatRoleLabel("super_admin"), "Super Admin (IT)");
  assert.equal(formatRoleLabel("admin"), "HR Admin");
  assert.equal(formatRoleLabel("recruiter"), "HR Staff");
});

test("role hierarchy management and assignment rules", () => {
  assert.equal(canManageTargetUser("super_admin", "admin", true), true);
  assert.equal(canManageTargetUser("super_admin", "super_admin", true), true);
  assert.equal(canManageTargetUser("admin", "recruiter", true), true);
  assert.equal(canManageTargetUser("admin", "admin", true), false);
  assert.equal(canManageTargetUser("admin", "super_admin", true), false);
  assert.equal(canManageTargetUser("admin", "admin", false), true);
  assert.equal(canManageTargetUser("recruiter", "recruiter", false), false);

  assert.equal(canAssignTargetRole("super_admin", "super_admin", true), true);
  assert.equal(
    canAssignTargetRole("super_admin", "super_admin", true, {
      actorIsPrimarySuperAdmin: false,
    }),
    false
  );
  assert.equal(
    canManageTargetUser("super_admin", "super_admin", true, {
      actorIsPrimarySuperAdmin: true,
      targetIsPrimarySuperAdmin: false,
    }),
    true
  );
  assert.equal(
    canManageTargetUser("super_admin", "super_admin", true, {
      actorIsPrimarySuperAdmin: true,
      targetIsPrimarySuperAdmin: true,
    }),
    false
  );
  assert.equal(
    canManageTargetUser("super_admin", "super_admin", true, {
      actorIsPrimarySuperAdmin: false,
      targetIsPrimarySuperAdmin: false,
    }),
    false
  );
  assert.equal(
    canManageTargetUser("super_admin", "admin", true, {
      actorIsPrimarySuperAdmin: false,
      targetIsPrimarySuperAdmin: false,
    }),
    true
  );
  assert.equal(canAssignTargetRole("admin", "super_admin", false), false);
  assert.equal(canAssignTargetRole("admin", "admin", false), true);
  assert.equal(canAssignTargetRole("admin", "admin", true), false);
  assert.equal(canAssignTargetRole("admin", "recruiter", true), true);

  const primaryId = resolvePrimarySuperAdminId([
    {
      id: "u2",
      email: "backup@company.com",
      role: "super_admin",
      is_active: true,
      created_at: "2026-11-27T08:00:00Z",
    },
    {
      id: "u1",
      email: "owner@company.com",
      role: "super_admin",
      is_active: true,
      created_at: "2026-11-27T06:00:00Z",
    },
  ]);
  assert.equal(primaryId, "u1");
  assert.equal(
    resolvePrimarySuperAdminId(
      [
        { id: "u1", email: "owner@company.com", role: "super_admin", is_active: true },
        { id: "u2", email: "backup@company.com", role: "super_admin", is_active: true },
      ],
      "BACKUP@COMPANY.COM"
    ),
    "u2"
  );
});

test("scanDocumentSecurity accepts clean PDF, benign OpenAction, DOCX, and images", () => {
  const cleanPdf = Buffer.from(
    "%PDF-1.5\n1 0 obj\n<< /Type /Catalog /OpenAction [2 0 R /Fit] >>\nendobj\n%%EOF",
    "latin1"
  );
  assert.equal(scanDocumentSecurity(cleanPdf, "pdf").ok, true);

  const cleanDocx = buildSyntheticZip([
    { name: "[Content_Types].xml" },
    { name: "word/document.xml" },
  ]);
  assert.equal(scanDocumentSecurity(cleanDocx, "docx").ok, true);

  const imageBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  assert.equal(scanDocumentSecurity(imageBytes, "jpg").ok, true);
});

test("scanDocumentSecurity rejects dangerous PDF payloads", () => {
  const jsPdf = Buffer.from(
    "%PDF-1.7\n1 0 obj\n<< /S /JavaScript /JS (app.alert(1)) >>\nendobj",
    "latin1"
  );
  assert.equal(scanDocumentSecurity(jsPdf, "pdf").ok, false);

  const launchPdf = Buffer.from(
    "%PDF-1.7\n1 0 obj\n<< /Type /Action /S /Launch /F (cmd.exe) >>\nendobj",
    "latin1"
  );
  assert.equal(scanDocumentSecurity(launchPdf, "pdf").ok, false);

  const embeddedPdf = Buffer.from(
    "%PDF-1.7\n1 0 obj\n<< /Type /Filespec /EF << /F 2 0 R >> /EmbeddedFile >>\nendobj",
    "latin1"
  );
  assert.equal(scanDocumentSecurity(embeddedPdf, "pdf").ok, false);

  const xfaPdf = Buffer.from(
    "%PDF-1.7\n1 0 obj\n<< /XFA 3 0 R >>\nendobj",
    "latin1"
  );
  assert.equal(scanDocumentSecurity(xfaPdf, "pdf").ok, false);

  const openUriPdf = Buffer.from(
    "%PDF-1.7\n1 0 obj\n<< /OpenAction << /S /URI /URI (https://evil.example) >> >>\nendobj",
    "latin1"
  );
  assert.equal(scanDocumentSecurity(openUriPdf, "pdf").ok, false);
});

test("scanDocumentSecurity rejects malicious DOCX archives", () => {
  const macroDocx = buildSyntheticZip([
    { name: "word/document.xml" },
    { name: "word/vbaProject.bin" },
  ]);
  assert.equal(scanDocumentSecurity(macroDocx, "docx").ok, false);

  const exeDocx = buildSyntheticZip([
    { name: "word/document.xml" },
    { name: "word/embeddings/payload.exe" },
  ]);
  assert.equal(scanDocumentSecurity(exeDocx, "docx").ok, false);

  const traversalDocx = buildSyntheticZip([{ name: "../../evil.txt" }]);
  assert.equal(scanDocumentSecurity(traversalDocx, "docx").ok, false);

  const zipBombDocx = buildSyntheticZip([
    {
      name: "word/document.xml",
      compressedSize: 100,
      uncompressedSize: 40_000_000,
    },
  ]);
  assert.equal(scanDocumentSecurity(zipBombDocx, "docx").ok, false);
});

test("blacklist tag and note helpers isolate __blacklist cleanly", () => {
  const initial = ["Kasir", "Sabar"];
  const flagged = addBlacklistTag(initial);
  assert.equal(isCandidateBlacklisted(flagged), true);
  assert.equal(flagged.includes(BLACKLIST_TAG), true);
  assert.deepEqual(getVisibleTalentTags(flagged), ["Kasir", "Sabar"]);

  const flaggedAgain = addBlacklistTag(flagged);
  assert.equal(flaggedAgain.filter((t) => t === BLACKLIST_TAG).length, 1);

  const cleared = removeBlacklistTag(flagged);
  assert.equal(isCandidateBlacklisted(cleared), false);
  assert.deepEqual(getVisibleTalentTags(cleared), ["Kasir", "Sabar"]);

  const note = formatBlacklistNote("Mangkir interview");
  assert.equal(parseBlacklistNote(note), "Mangkir interview");
  assert.equal(parseBlacklistNote("Catatan biasa"), null);
});
