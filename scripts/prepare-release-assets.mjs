import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const [artifactRoot, outputRoot] = process.argv.slice(2);
if (!artifactRoot || !outputRoot) {
  throw new Error("Usage: node scripts/prepare-release-assets.mjs <artifact-root> <output-root>");
}

const tag = process.env.ASKORACT_RELEASE_TAG || process.env.GITHUB_REF_NAME;
const version = tag?.match(/^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/)?.[1];
if (!version) {
  throw new Error("Release tags must use vMAJOR.MINOR.PATCH, optionally followed by a prerelease suffix.");
}

const config = JSON.parse(await readFile("src-tauri/tauri.conf.json", "utf8"));
if (config.version !== version) {
  throw new Error(`Release tag v${version} does not match app version ${config.version}.`);
}

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const filePath = path.join(directory, entry.name);
      return entry.isDirectory() ? listFiles(filePath) : [filePath];
    }),
  );
  return nested.flat();
}

function findOne(files, predicate, description) {
  const matches = files.filter((filePath) => predicate(path.basename(filePath)));
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one ${description}, found ${matches.length}.`);
  }
  return matches[0];
}

async function sha256(filePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

await mkdir(outputRoot, { recursive: true });
const repository = "Hetawk/askoract-desktop";
const targets = [
  {
    folder: "askoract-macos-arm64",
    platform: "darwin-aarch64",
    updatePattern: (name) => name.endsWith(".app.tar.gz"),
    updateName: `AskOrAct_${version}_aarch64.app.tar.gz`,
    installerPattern: (name) => name.endsWith(".dmg"),
    installerName: `AskOrAct_${version}_aarch64.dmg`,
  },
  {
    folder: "askoract-macos-x64",
    platform: "darwin-x86_64",
    updatePattern: (name) => name.endsWith(".app.tar.gz"),
    updateName: `AskOrAct_${version}_x64.app.tar.gz`,
    installerPattern: (name) => name.endsWith(".dmg"),
    installerName: `AskOrAct_${version}_x64.dmg`,
  },
  {
    folder: "askoract-windows-x64",
    platform: "windows-x86_64",
    updatePattern: (name) => name.endsWith(".exe"),
    updateName: `AskOrAct_${version}_x64-setup.exe`,
    installerPattern: (name) => name.endsWith(".exe"),
    installerName: `AskOrAct_${version}_x64-setup.exe`,
  },
  {
    folder: "askoract-linux-x64",
    platform: "linux-x86_64",
    updatePattern: (name) => name.endsWith(".AppImage"),
    updateName: `AskOrAct_${version}_x64.AppImage`,
    installerPattern: (name) => name.endsWith(".AppImage"),
    installerName: `AskOrAct_${version}_x64.AppImage`,
  },
  {
    folder: "askoract-linux-arm64",
    platform: "linux-aarch64",
    updatePattern: (name) => name.endsWith(".AppImage"),
    updateName: `AskOrAct_${version}_aarch64.AppImage`,
    installerPattern: (name) => name.endsWith(".AppImage"),
    installerName: `AskOrAct_${version}_aarch64.AppImage`,
  },
];

const platforms = {};
const releaseFiles = new Set();
async function copyAsset(source, name) {
  if (releaseFiles.has(name)) {
    throw new Error(`Duplicate release asset filename: ${name}`);
  }
  releaseFiles.add(name);
  const destination = path.join(outputRoot, name);
  await copyFile(source, destination);
  return destination;
}

for (const target of targets) {
  const files = await listFiles(path.join(artifactRoot, target.folder));
  const bundle = findOne(files, target.updatePattern, `${target.platform} signed update bundle`);
  const signaturePath = `${bundle}.sig`;
  await access(signaturePath);
  const signature = (await readFile(signaturePath, "utf8")).trim();
  if (!signature) {
    throw new Error(`The ${target.platform} update signature is empty.`);
  }

  await copyAsset(bundle, target.updateName);
  await copyAsset(signaturePath, `${target.updateName}.sig`);
  const assetUrl = `https://github.com/${repository}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(target.updateName)}`;
  platforms[target.platform] = { signature, url: assetUrl };

  if (target.installerName !== target.updateName) {
    const installer = findOne(files, target.installerPattern, `${target.platform} installer`);
    await copyAsset(installer, target.installerName);
  }
}

/** Plain-language notes for this version from CHANGELOG.md (empty if missing). */
async function changelogNotes() {
  try {
    const changelog = await readFile("CHANGELOG.md", "utf8");
    const heading = new RegExp(`^## ${version.replaceAll(".", "\\.")}\\s*$`, "m").exec(changelog);
    if (!heading) {
      return "";
    }
    const rest = changelog.slice(heading.index + heading[0].length);
    const next = rest.search(/^## /m);
    return (next === -1 ? rest : rest.slice(0, next)).trim();
  } catch {
    return "";
  }
}

const notes = await changelogNotes();
if (notes) {
  // Kept next to (not inside) the asset folder so it is not uploaded as a release file.
  await writeFile(path.join(path.dirname(path.resolve(outputRoot)), "RELEASE_NOTES.md"), `${notes}\n`);
}

const manifest = {
  version,
  notes: notes || `AskOrAct Desktop ${version} is available. Review the release notes on GitHub.`,
  pub_date: new Date().toISOString(),
  platforms,
};
await writeFile(path.join(outputRoot, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

const checksums = [];
for (const fileName of [...releaseFiles, "latest.json"].sort()) {
  checksums.push(`${await sha256(path.join(outputRoot, fileName))}  ${fileName}`);
}
await writeFile(path.join(outputRoot, "SHA256SUMS.txt"), `${checksums.join("\n")}\n`);
console.log(`Prepared ${releaseFiles.size} signed assets, latest.json, and SHA256SUMS.txt.`);
