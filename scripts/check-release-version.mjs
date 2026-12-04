import { readFile } from "node:fs/promises";

const tag = process.env.ASKORACT_RELEASE_TAG || process.env.GITHUB_REF_NAME;
const version = tag?.match(/^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/)?.[1];

if (!version) {
  throw new Error("Release tags must use vMAJOR.MINOR.PATCH, optionally followed by a prerelease suffix.");
}

const [packageJson, tauriConfig, cargoToml] = await Promise.all([
  readFile("package.json", "utf8").then(JSON.parse),
  readFile("src-tauri/tauri.conf.json", "utf8").then(JSON.parse),
  readFile("src-tauri/Cargo.toml", "utf8"),
]);
const cargoVersion = cargoToml.match(/^\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m)?.[1];
const versions = {
  package: packageJson.version,
  tauri: tauriConfig.version,
  cargo: cargoVersion,
};

if (Object.values(versions).some((candidate) => candidate !== version)) {
  throw new Error(
    `Release tag v${version} must match package.json, tauri.conf.json, and Cargo.toml versions: ${JSON.stringify(versions)}`,
  );
}

const changelog = await readFile("CHANGELOG.md", "utf8").catch(() => "");
if (!new RegExp(`^## ${version.replaceAll(".", "\\.")}\\s*$`, "m").test(changelog)) {
  throw new Error(`CHANGELOG.md needs a "## ${version}" section with plain-language release notes.`);
}

const nsis = tauriConfig.bundle?.windows?.nsis;
if (nsis?.installerIcon !== "icons/icon.ico" || nsis?.uninstallerIcon !== "icons/icon.ico") {
  throw new Error(
    "tauri.conf.json must set bundle.windows.nsis.installerIcon and uninstallerIcon to icons/icon.ico (otherwise Windows setup.exe keeps the generic NSIS icon).",
  );
}
const icons = tauriConfig.bundle?.icon ?? [];
for (const required of ["icons/icon.ico", "icons/icon.png"]) {
  if (!icons.includes(required)) {
    throw new Error(`tauri.conf.json bundle.icon must include ${required}.`);
  }
}

console.log(`Release tag v${version} matches all desktop package versions.`);
