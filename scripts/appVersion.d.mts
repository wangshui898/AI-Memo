export declare const VERSION_CODE_STRIDE: number;

export declare function resolveAppVersion(input: {
  baseVersion: string;
  runNumber: number;
  runAttempt?: number;
}): { versionCode: number; versionName: string };
