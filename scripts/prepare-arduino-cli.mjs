import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import extractZip from 'extract-zip';

const version = '1.6.1';
const archiveName = `arduino-cli_${version}_Windows_64bit.zip`;
const archiveSha256 = 'af2575009a30a0e7963985322857c8ec2439f8ed026c06f293219ee314f99d87';
const downloadUrl = `https://github.com/arduino/arduino-cli/releases/download/v${version}/${archiveName}`;
const cacheDir = fileURLToPath(new URL(`../.cache/arduino-cli-${version}/`, import.meta.url));
const archivePath = path.join(cacheDir, archiveName);
const temporaryArchivePath = `${archivePath}.download`;
const extractedDir = path.join(cacheDir, 'extracted');

async function sha256(filePath) {
  return createHash('sha256').update(await readFile(filePath)).digest('hex');
}

await mkdir(cacheDir, { recursive: true });

let archiveIsValid = false;
try {
  archiveIsValid = (await sha256(archivePath)) === archiveSha256;
} catch {
  archiveIsValid = false;
}

if (!archiveIsValid) {
  console.log(`Downloading Arduino CLI ${version} for Windows x64...`);
  const response = await fetch(downloadUrl);
  if (!response.ok || !response.body) {
    throw new Error(`Arduino CLI download failed: HTTP ${response.status}`);
  }
  await rm(temporaryArchivePath, { force: true });
  try {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temporaryArchivePath));
    const actualSha256 = await sha256(temporaryArchivePath);
    if (actualSha256 !== archiveSha256) {
      throw new Error(`Arduino CLI checksum mismatch: ${actualSha256}`);
    }
    await rename(temporaryArchivePath, archivePath);
  } catch (error) {
    await rm(temporaryArchivePath, { force: true });
    throw error;
  }
}

await rm(extractedDir, { recursive: true, force: true });
await mkdir(extractedDir, { recursive: true });
await extractZip(archivePath, { dir: extractedDir });

const cliPath = path.join(extractedDir, 'arduino-cli.exe');
const licensePath = path.join(extractedDir, 'LICENSE.txt');
const outputCliPath = path.join(cacheDir, 'arduino-cli.exe');
const outputLicensePath = path.join(cacheDir, 'LICENSE.txt');

await copyFile(cliPath, outputCliPath);
await copyFile(licensePath, outputLicensePath);
console.log(`Verified and staged Arduino CLI ${version}.`);
