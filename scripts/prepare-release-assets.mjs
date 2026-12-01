import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const [artifactRoot, outputRoot] = process.argv.slice(2);
if (!artifactRoot || !outputRoot) {
  throw new Error("Usage: node scripts/prepare-release-assets.mjs <artifact-root> <output-root>");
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

async function sha256(filePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}

const installers = (await listFiles(artifactRoot))
  .filter((filePath) => /\.(?:dmg|exe|appimage)$/i.test(filePath))
  .sort((left, right) => path.basename(left).localeCompare(path.basename(right)));

const counts = {
  dmg: installers.filter((filePath) => /\.dmg$/i.test(filePath)).length,
  exe: installers.filter((filePath) => /\.exe$/i.test(filePath)).length,
  appimage: installers.filter((filePath) => /\.appimage$/i.test(filePath)).length,
};
if (counts.dmg !== 2 || counts.exe !== 1 || counts.appimage !== 2) {
  throw new Error(`Expected two DMGs, one Windows installer, and two AppImages; found ${JSON.stringify(counts)}.`);
}

await mkdir(outputRoot, { recursive: true });
const names = new Set();
const checksums = [];
for (const source of installers) {
  const fileName = path.basename(source);
  if (names.has(fileName)) {
    throw new Error(`Duplicate release asset filename: ${fileName}`);
  }
  names.add(fileName);
  const destination = path.join(outputRoot, fileName);
  await copyFile(source, destination);
  checksums.push(`${await sha256(destination)}  ${fileName}`);
}

await writeFile(path.join(outputRoot, "SHA256SUMS.txt"), `${checksums.join("\n")}\n`);
console.log(`Prepared ${installers.length} installer assets and SHA256SUMS.txt.`);
