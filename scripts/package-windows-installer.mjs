// Packages the Windows x64 NSIS setup program in a ZIP that holds only the setup .exe.
// Build the installer first, for example from macOS:
//   npm run tauri -w @bookmarktivity/desktop -- build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis
// On Windows, drop `--runner cargo-xwin` but keep `--target x86_64-pc-windows-msvc`, so the output path is the same.
//
// Why an installer rather than a copied .exe: Windows marks downloaded files, and files extracted or copied from
// them, as coming from the internet, and SmartScreen checks a marked program each time it starts. A program the
// setup program writes during installation carries no such mark, so only the setup program itself is checked.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkWindowsInstaller } from "./check-windows-installer.mjs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || "")) {
  console.error("Usage: node scripts/package-windows-installer.mjs X.Y.Z");
  process.exit(1);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tauri = JSON.parse(readFileSync(resolve(root, "apps/desktop/src-tauri/tauri.conf.json"), "utf8"));
if (tauri.version !== version) throw new Error(`Tauri version ${tauri.version} does not match ${version}`);

const nsis = resolve(root, "apps/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis");
const setup = resolve(nsis, `Bookmarktivity_${version}_x64-setup.exe`);
if (!existsSync(setup)) throw new Error(`Missing installer: ${setup}`);
const { sha256 } = checkWindowsInstaller(setup);

const zip = resolve(nsis, `Bookmarktivity_${version}_x64-setup.zip`);
rmSync(zip, { force: true });
if (process.platform === "win32") {
  execFileSync("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${setup}' -DestinationPath '${zip}'`], { stdio: "inherit" });
} else {
  execFileSync("zip", ["-q", "-X", zip, basename(setup)], { cwd: nsis, stdio: "inherit" });
}
console.log(`${basename(setup)}: ${sha256}`);
console.log(zip);
