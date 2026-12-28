import { describe, expect, it } from 'vitest';
import { EXIT_BACK_WINDOW_MS, hasInAppHistory, shouldExitAfterSecondBack } from '@/utils/backNavigation';

describe('Android system back navigation', () => {
  it('exits only when the second back press happens inside the two-second prompt window', () => {
    expect(EXIT_BACK_WINDOW_MS).toBe(2_000);
    expect(shouldExitAfterSecondBack(0, 100)).toBe(false);
    expect(shouldExitAfterSecondBack(1_000, 1_000)).toBe(true);
    expect(shouldExitAfterSecondBack(1_000, 3_000)).toBe(true);
    expect(shouldExitAfterSecondBack(1_000, 3_001)).toBe(false);
  });

  it('uses real in-app history when vue-router recorded a parent entry', () => {
    expect(hasInAppHistory({ back: '/assistant', current: '/settings' })).toBe(true);
    expect(hasInAppHistory({ back: null, current: '/memo' })).toBe(false);
    expect(hasInAppHistory({ back: '' })).toBe(false);
    expect(hasInAppHistory(null)).toBe(false);
  });
});
