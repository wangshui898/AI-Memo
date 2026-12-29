import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('shared rounded back button', () => {
  it('uses the round-capped NaviX arrow everywhere a subpage back button is rendered', () => {
    const component = readFileSync(resolve(process.cwd(), 'src/components/BackButton.vue'), 'utf8');
    const views = ['MemoDetailView.vue', 'NoteDetailView.vue', 'MemoEditorView.vue', 'SettingsView.vue'];

    expect(component).toContain('d="M14.5 5.5 8 12l6.5 6.5"');
    expect(component).toContain('stroke-linecap: round; stroke-linejoin: round;');
    expect(component).toContain('border-radius: 50%');
    for (const view of views) {
      const source = readFileSync(resolve(process.cwd(), 'src/views', view), 'utf8');
      expect(source).toContain("import BackButton from '@/components/BackButton.vue';");
      expect(source).toContain('<BackButton label=');
      expect(source).not.toContain('>‹</button>');
      expect(source).not.toContain('class="round-back"');
    }
  });
});
