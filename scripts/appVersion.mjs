import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const VERSION_CODE_STRIDE = 1000;

/**
 * GitHub run_number 每次新构建严格递增；乘步长后再加 run_attempt，使同一构建的重跑也得到更大的 versionCode。
 * versionName 采用流行的主.次.构建号形式，重跑时追加 attempt 便于人工区分。
 */
export function resolveAppVersion({ baseVersion, runNumber, runAttempt = 1 }) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(baseVersion ?? ''));
  if (!match) throw new Error(`package.json version 不符合语义化版本格式：${String(baseVersion)}`);
  if (!Number.isSafeInteger(runNumber) || runNumber < 1) throw new Error(`GITHUB_RUN_NUMBER 无效：${String(runNumber)}`);
  if (!Number.isSafeInteger(runAttempt) || runAttempt < 1 || runAttempt >= VERSION_CODE_STRIDE) {
    throw new Error(`GITHUB_RUN_ATTEMPT 必须在 1 到 ${VERSION_CODE_STRIDE - 1} 之间：${String(runAttempt)}`);
  }
  const versionCode = runNumber * VERSION_CODE_STRIDE + runAttempt;
  if (versionCode < 2 || versionCode > 2_100_000_000) throw new Error(`生成的 Android versionCode 超出范围：${versionCode}`);
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const versionName = `${major}.${minor}.${runNumber}${runAttempt > 1 ? `.${runAttempt}` : ''}`;
  return { versionCode, versionName };
}

function main() {
  const packagePath = new URL('../package.json', import.meta.url);
  const baseVersion = JSON.parse(readFileSync(packagePath, 'utf8')).version;
  const runNumber = Number(process.env.GITHUB_RUN_NUMBER);
  const runAttempt = Number(process.env.GITHUB_RUN_ATTEMPT || '1');
  const version = resolveAppVersion({ baseVersion, runNumber, runAttempt });
  const envFile = process.env.GITHUB_ENV;
  if (envFile) {
    appendFileSync(envFile, `APP_VERSION_CODE=${version.versionCode}\nAPP_VERSION_NAME=${version.versionName}\n`);
  }
  const summary = `- App versionName: **${version.versionName}**\n- Android versionCode: **${version.versionCode}**\n- GitHub run: **#${runNumber} / attempt ${runAttempt}**\n`;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(`App version: ${version.versionName} (versionCode ${version.versionCode}), run #${runNumber}, attempt ${runAttempt}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
