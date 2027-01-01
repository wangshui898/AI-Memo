import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(process.cwd(), 'src/components/PermissionSettings.vue'), 'utf8');

describe('permission settings live refresh', () => {
  it('refreshes after returning from system settings, focus or app resume and drops stale checks', () => {
    expect(source).toContain("import { App as CapacitorApp } from '@capacitor/app';");
    expect(source).toContain("document.addEventListener('visibilitychange', refreshWhenVisible);");
    expect(source).toContain("window.addEventListener('focus', refreshWhenFocused);");
    expect(source).toContain("CapacitorApp.addListener('appStateChange', onAppStateChange)");
    expect(source).toContain('if (event.isActive) schedulePermissionRefresh(80);');
    expect(source).toContain('const sequence = ++checkSequence;');
    expect(source).toContain("if (!disposed && sequence === checkSequence) {");
    expect(source).toContain('document.removeEventListener(\'visibilitychange\', refreshWhenVisible);');
    expect(source).toContain('window.removeEventListener(\'focus\', refreshWhenFocused);');
    expect(source).toContain('if (appStateHandle) void appStateHandle.remove();');
  });
});
