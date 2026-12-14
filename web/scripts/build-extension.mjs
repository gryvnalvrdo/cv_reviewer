import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(webDir, "..");
const extDir = path.join(repoRoot, "extension");
const downloadsDir = path.join(webDir, "public", "downloads");
const zipPath = path.join(downloadsDir, "cv-reviewer-extension.zip");

const configJsonPath = path.join(extDir, "config.json");
const configJsPath = path.join(extDir, "config.js");
const manifestPath = path.join(extDir, "manifest.json");

const baseConfig = JSON.parse(fs.readFileSync(configJsonPath, "utf8"));
const envVersion = (process.env.NEXT_PUBLIC_EXTENSION_VERSION || "").trim();
const envAppUrl = (process.env.NEXT_PUBLIC_APP_URL || "").trim();

const resolvedVersion = envVersion || String(baseConfig.version || "2.5.0");
let resolvedBaseUrl = String(baseConfig.defaultBaseUrl || "").replace(/\/+$/, "");

const patternSet = new Set(
  Array.isArray(baseConfig.portalUrlPatterns)
    ? baseConfig.portalUrlPatterns.map((p) => String(p).trim()).filter(Boolean)
    : []
);

if (envAppUrl) {
  try {
    const origin = new URL(envAppUrl).origin;
    resolvedBaseUrl = origin;
    patternSet.add(`${origin}/*`);
  } catch {
  }
}

const resolvedPatterns = Array.from(patternSet);

const configJsContent = [
  "globalThis.CVR_EXTENSION_CONFIG = {",
  `  version: ${JSON.stringify(resolvedVersion)},`,
  `  defaultBaseUrl: ${JSON.stringify(resolvedBaseUrl)},`,
  `  portalUrlPatterns: ${JSON.stringify(resolvedPatterns, null, 2).replace(/\n/g, "\n  ")},`,
  "};",
  "",
].join("\n");

fs.writeFileSync(configJsPath, configJsContent, "utf8");

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
manifest.version = resolvedVersion;

const jobBoardHostPatterns = (manifest.host_permissions || []).filter(
  (p) =>
    !resolvedPatterns.includes(p) &&
    !/megaponsel\.web\.id|\.vercel\.app|localhost:3000|127\.0\.0\.1:3000/i.test(p)
);
manifest.host_permissions = [...jobBoardHostPatterns, ...resolvedPatterns];

if (Array.isArray(manifest.content_scripts)) {
  manifest.content_scripts = manifest.content_scripts.map((entry) => {
    if (Array.isArray(entry.js) && entry.js.includes("bridge.js")) {
      return { ...entry, matches: resolvedPatterns };
    }
    return entry;
  });
}

fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

fs.mkdirSync(downloadsDir, { recursive: true });
if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath);
}

if (process.platform === "win32") {
  const escapedSrc = path.join(extDir, "*").replace(/'/g, "''");
  const escapedDest = zipPath.replace(/'/g, "''");
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      `Compress-Archive -Path '${escapedSrc}' -DestinationPath '${escapedDest}' -Force`,
    ],
    { stdio: "inherit" }
  );
} else {
  execFileSync("zip", ["-r", zipPath, "."], { cwd: extDir, stdio: "inherit" });
}

const stats = fs.statSync(zipPath);
console.log(
  `Built ${zipPath} (${stats.size} bytes) · v${resolvedVersion} · ${resolvedBaseUrl}`
);
