export interface UpdateManifestFile {
  versionCode: number;
  versionName: string;
  apkFile: string;
  sha256: string;
  size: number;
  publishedAt: number;
  notes: string;
  majorUpdate: boolean;
}

export function releaseApkFileName(versionName: string): string;
export function buildUpdateManifest(input: Partial<UpdateManifestFile>): UpdateManifestFile;
export function sha256File(path: string): string;
export function prepareReleaseFiles(input: {
  versionCode: number;
  versionName: string;
  sourceApk: string;
  notes?: string;
  majorUpdate?: boolean;
  outputDir?: string;
  publishedAt?: number;
}): { apkFile: string; apkPath: string; manifestPath: string; notesPath: string; manifest: UpdateManifestFile };
