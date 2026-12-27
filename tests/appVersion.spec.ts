import { describe, expect, it } from 'vitest';
import { resolveAppVersion, VERSION_CODE_STRIDE } from '../scripts/appVersion.mjs';

describe('CI app versioning', () => {
  it('increments versionCode every workflow run and rerun, and derives a SemVer-style versionName from package base', () => {
    const first = resolveAppVersion({ baseVersion: '1.0.0', runNumber: 1, runAttempt: 1 });
    const second = resolveAppVersion({ baseVersion: '1.0.0', runNumber: 2, runAttempt: 1 });
    const rerun = resolveAppVersion({ baseVersion: '1.0.0', runNumber: 2, runAttempt: 2 });
    const next = resolveAppVersion({ baseVersion: '1.0.0', runNumber: 3, runAttempt: 1 });
    expect(first).toEqual({ versionCode: VERSION_CODE_STRIDE + 1, versionName: '1.0.1' });
    expect(second).toEqual({ versionCode: VERSION_CODE_STRIDE * 2 + 1, versionName: '1.0.2' });
    expect(rerun).toEqual({ versionCode: VERSION_CODE_STRIDE * 2 + 2, versionName: '1.0.2.2' });
    expect(next).toEqual({ versionCode: VERSION_CODE_STRIDE * 3 + 1, versionName: '1.0.3' });
    expect([first.versionCode, second.versionCode, rerun.versionCode, next.versionCode]).toEqual([...[first.versionCode, second.versionCode, rerun.versionCode, next.versionCode]].sort((a, b) => a - b));
    expect(resolveAppVersion({ baseVersion: '2.4.9-beta.1', runNumber: 128, runAttempt: 1 })).toEqual({ versionCode: 128_001, versionName: '2.4.128' });
    expect(() => resolveAppVersion({ baseVersion: 'v1', runNumber: 1, runAttempt: 1 })).toThrow('语义化版本');
    expect(() => resolveAppVersion({ baseVersion: '1.0.0', runNumber: 0, runAttempt: 1 })).toThrow('GITHUB_RUN_NUMBER');
    expect(() => resolveAppVersion({ baseVersion: '1.0.0', runNumber: 2, runAttempt: VERSION_CODE_STRIDE })).toThrow('GITHUB_RUN_ATTEMPT');
  });
});
