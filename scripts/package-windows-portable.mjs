// Packages the Windows x64 app as a portable ZIP: Bookmarktivity.exe and a README, run without installing.
// Build the executable first (no installer), for example from macOS:
//   npm run tauri -w @bookmarktivity/desktop -- build --runner cargo-xwin --target x86_64-pc-windows-msvc --no-bundle
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkWindowsInstaller } from "./check-windows-installer.mjs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || "")) {
  console.error("Usage: node scripts/package-windows-portable.mjs X.Y.Z");
  process.exit(1);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tauri = JSON.parse(readFileSync(resolve(root, "apps/desktop/src-tauri/tauri.conf.json"), "utf8"));
if (tauri.version !== version) throw new Error(`Tauri version ${tauri.version} does not match ${version}`);

const release = resolve(root, "apps/desktop/src-tauri/target/x86_64-pc-windows-msvc/release");
const exe = resolve(release, "bookmarktivity-desktop.exe");
if (!existsSync(exe)) throw new Error(`Missing executable: ${exe}`);
checkWindowsInstaller(exe);

const readme = `Bookmarktivity ${version} for Windows x64 (portable)

Run Bookmarktivity.exe. Nothing is installed: keep the folder anywhere, for
example on the desktop or a USB drive, and delete it to remove the app.

Requirements
- Windows 10 or 11, 64-bit.
- Microsoft Edge WebView2 Runtime. It comes with Windows 11 and current
  Windows 10. If the app does not open, install the Evergreen runtime from
  https://developer.microsoft.com/microsoft-edge/webview2/

Your settings and local folders
The app keeps its preferences and local folders in your Windows user profile,
in %APPDATA%\\Bookmarktivity, not next to the .exe, and the WebView2 runtime
keeps its cache in %LOCALAPPDATA%\\${tauri.identifier}. Deleting the app's
folder does not delete them; delete those folders too to remove everything.

This build is unsigned. Windows SmartScreen may warn the first time you run
it: choose "More info", then "Run anyway", only if you trust the download.
Compare the ZIP's SHA-256 with SHA256SUMS.txt from the release first.

Browser bookmarks are read only: Bookmarktivity never changes browser files.
`;

const staging = mkdtempSync(join(tmpdir(), "bookmarktivity-portable-"));
try {
  const folder = join(staging, `Bookmarktivity-v${version}-windows-x64-portable`);
  mkdirSync(folder);
  copyFileSync(exe, join(folder, "Bookmarktivity.exe"));
  writeFileSync(join(folder, "README.txt"), readme.replace(/\n/g, "\r\n"));
  const outDir = resolve(release, "bundle/portable");
  mkdirSync(outDir, { recursive: true });
  const zip = resolve(outDir, `Bookmarktivity_${version}_x64-portable.zip`);
  rmSync(zip, { force: true });
  if (process.platform === "win32") {
    execFileSync("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${folder}' -DestinationPath '${zip}'`], { stdio: "inherit" });
  } else {
    execFileSync("zip", ["-q", "-r", "-X", zip, `Bookmarktivity-v${version}-windows-x64-portable`], { cwd: staging, stdio: "inherit" });
  }
  console.log(zip);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
