import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildUpdateManifest, prepareReleaseFiles, releaseApkFileName } from '../scripts/releaseMetadata.mjs';

describe('release APK metadata', () => {
  const directories: string[] = [];
  afterEach(() => {
    for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
  });

  it('uses a versioned APK name and creates a checksummed update manifest', () => {
    const directory = mkdtempSync(join(tmpdir(), 'ai-memo-release-'));
    directories.push(directory);
    const source = join(directory, 'app-release.apk');
    writeFileSync(source, 'signed-apk-content');
    const prepared = prepareReleaseFiles({
      versionCode: 142001, versionName: '1.0.142', sourceApk: source, outputDir: join(directory, 'release'), notes: '修复同步问题', publishedAt: 1_790_000_000_000,
    });
    expect(prepared.apkFile).toBe('AI-Memo_v1.0.142.apk');
    expect(prepared.manifest).toMatchObject({ versionCode: 142001, versionName: '1.0.142', apkFile: 'AI-Memo_v1.0.142.apk', notes: '修复同步问题', majorUpdate: false });
    expect(prepared.manifest.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.parse(readFileSync(prepared.manifestPath, 'utf8'))).toEqual(prepared.manifest);
    expect(readFileSync(prepared.notesPath, 'utf8')).toBe('修复同步问题\n');
  });

  it('rejects mismatched names and invalid checksums', () => {
    expect(releaseApkFileName('1.0.142.2')).toBe('AI-Memo_v1.0.142.2.apk');
    expect(() => releaseApkFileName('v1.34')).toThrow('版本号');
    expect(() => buildUpdateManifest({ versionCode: 1, versionName: '1.0.1', apkFile: 'wrong.apk', sha256: 'a'.repeat(64), size: 10, publishedAt: 1 })).toThrow('文件名');
    expect(() => buildUpdateManifest({ versionCode: 1, versionName: '1.0.1', apkFile: 'AI-Memo_v1.0.1.apk', sha256: 'bad', size: 10, publishedAt: 1 })).toThrow('SHA-256');
    expect(() => buildUpdateManifest({ versionCode: 1, versionName: '1.0.1', apkFile: 'AI-Memo_v1.0.1.apk', sha256: 'a'.repeat(64), size: 10, publishedAt: 1, majorUpdate: 'yes' as unknown as boolean })).toThrow('majorUpdate');
    expect(buildUpdateManifest({ versionCode: 1, versionName: '1.0.1', apkFile: 'AI-Memo_v1.0.1.apk', sha256: 'a'.repeat(64), size: 10, publishedAt: 1, majorUpdate: true }).majorUpdate).toBe(true);
  });
});
