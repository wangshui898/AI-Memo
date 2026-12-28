import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:\.\d+)?$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;

export function releaseApkFileName(versionName) {
  const value = String(versionName ?? '').trim();
  if (!VERSION_PATTERN.test(value)) throw new Error(`发布版本号格式不正确：${value || '(空)'}`);
  return `AI-Memo_v${value}.apk`;
}

export function buildUpdateManifest(input) {
  const versionCode = Number(input.versionCode);
  const versionName = String(input.versionName ?? '').trim();
  const apkFile = String(input.apkFile ?? '').trim();
  const sha256 = String(input.sha256 ?? '').trim().toLowerCase();
  const size = Number(input.size);
  const publishedAt = Number(input.publishedAt);
  const notes = String(input.notes ?? '').trim().slice(0, 10_000);
  if (input.majorUpdate !== undefined && typeof input.majorUpdate !== 'boolean') throw new Error('majorUpdate 必须是布尔值。');
  const majorUpdate = input.majorUpdate === true;
  if (!Number.isSafeInteger(versionCode) || versionCode <= 0) throw new Error('versionCode 必须是正整数。');
  if (releaseApkFileName(versionName) !== apkFile) throw new Error('APK 文件名必须与版本号一致。');
  if (!SHA256_PATTERN.test(sha256)) throw new Error('SHA-256 格式不正确。');
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error('APK 大小不正确。');
  if (!Number.isFinite(publishedAt) || publishedAt <= 0) throw new Error('发布时间不正确。');
  return { versionCode, versionName, apkFile, sha256: sha256.toLowerCase(), size, publishedAt: Math.round(publishedAt), notes, majorUpdate };
}

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function prepareReleaseFiles(input) {
  const apkFile = releaseApkFileName(input.versionName);
  const outputDir = input.outputDir || 'release';
  mkdirSync(outputDir, { recursive: true });
  const outputApk = join(outputDir, apkFile);
  copyFileSync(input.sourceApk, outputApk);
  const size = statSync(outputApk).size;
  const manifest = buildUpdateManifest({
    versionCode: input.versionCode,
    versionName: input.versionName,
    apkFile,
    sha256: sha256File(outputApk),
    size,
    publishedAt: input.publishedAt ?? Date.now(),
    notes: input.notes,
    majorUpdate: input.majorUpdate === true,
  });
  const outputManifest = join(outputDir, 'update.json');
  writeFileSync(outputManifest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  const outputNotes = join(outputDir, 'release-notes.md');
  writeFileSync(outputNotes, `${manifest.notes}\n`, 'utf8');
  return { apkFile, apkPath: outputApk, manifestPath: outputManifest, notesPath: outputNotes, manifest };
}

function main() {
  const versionCode = Number(process.env.APP_VERSION_CODE);
  const versionName = String(process.env.APP_VERSION_NAME ?? '').trim();
  const sourceApk = process.env.RELEASE_SOURCE_APK || 'android/app/build/outputs/apk/release/app-release.apk';
  const notesFile = String(process.env.RELEASE_NOTES_FILE ?? '').trim();
  const fileNotes = notesFile ? readFileSync(notesFile, 'utf8').trim() : '';
  const notes = String(process.env.RELEASE_NOTES ?? '').trim() || fileNotes || `AI-Memo ${versionName} 更新。`;
  const majorUpdate = String(process.env.MAJOR_UPDATE ?? '').trim().toLowerCase() === 'true';
  const prepared = prepareReleaseFiles({ versionCode, versionName, sourceApk, notes, majorUpdate, outputDir: process.env.RELEASE_OUTPUT_DIR || 'release' });
  const envFile = process.env.GITHUB_ENV;
  if (envFile) {
    appendFileSync(envFile, `APP_RELEASE_APK=${prepared.apkFile}\nAPP_RELEASE_TAG=v${prepared.manifest.versionName}\nAPP_RELEASE_NOTES_FILE=${prepared.notesPath}\nAPP_MAJOR_UPDATE=${prepared.manifest.majorUpdate ? 'true' : 'false'}\n`);
  }
  const summary = `- Release tag: **v${prepared.manifest.versionName}**\n- APK: **${prepared.apkFile}**\n- Size: **${prepared.manifest.size} bytes**\n- SHA-256: \`${prepared.manifest.sha256}\`\n`;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(`Prepared ${prepared.apkFile} (${prepared.manifest.size} bytes), sha256=${prepared.manifest.sha256}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
