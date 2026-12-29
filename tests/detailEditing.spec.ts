import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'vue/compiler-sfc';

function read(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

function templateOf(relativePath: string): string {
  const filename = resolve(process.cwd(), relativePath);
  return parse(read(relativePath), { filename }).descriptor.template?.content ?? '';
}

describe('inline detail editing', () => {
  it('removes the dedicated memo edit page while keeping inline title, content, priority and 15 minute time controls', () => {
    const router = read('src/router/index.ts');
    const memoDetail = read('src/views/MemoDetailView.vue');

    expect(router).not.toContain("name: 'memo-edit'");
    expect(router).toContain("redirect: (to) => ({ name: 'memo-detail', params: { id: to.params.id } })");
    expect(memoDetail).toContain('class="title-editor"');
    expect(memoDetail).toContain('class="content-editor"');
    expect(memoDetail).toContain('class="priority-picker"');
    expect(memoDetail).toContain('@click="shiftReminder(-15)"');
    expect(memoDetail).toContain('@click="shiftReminder(15)"');
    expect(memoDetail).not.toContain("name: 'memo-edit'");
  });

  it('uses the editable layered note detail with category, copy action and deleted history preview', () => {
    const noteDetail = read('src/views/NoteDetailView.vue');
    const noteTemplate = templateOf('src/views/NoteDetailView.vue');
    const notesTemplate = templateOf('src/views/NotesView.vue');

    expect(noteTemplate).toContain('class="category-picker"');
    expect(noteTemplate).toContain('class="copy-icon-button"');
    expect(noteTemplate).toContain('class="content-surface"');
    expect(noteTemplate).not.toContain('@click="startEdit"');
    expect(noteDetail).toContain("const readOnly = computed(() => Boolean(note.value && (note.value.deletedAt !== null || note.value.archivedAt !== null || busy.value)));");
    expect(notesTemplate).toContain('@click="activateDeletedHistory(note)"');
  });

  it('keeps closed repeat controls visible as disabled and only locks the speaker for a closed non-repeating alarm', () => {
    const card = read('src/components/MemoCard.vue');

    expect(card).toContain('const showRepeatControl = computed(() => props.memo.status === \'active\' && props.memo.scheduledAt !== null && props.memo.reminderStatus !== null);');
    expect(card).toContain('const repeatDisabled = computed(() => !alarmVisualOn.value || Boolean(props.repeatBusy));');
    expect(card).toContain('const speakerLockedOff = computed(() => reminderClosed.value && currentRepeatRule.value === null);');
    expect(card).toContain(':class="{ active: alarmVisualOn, locked: speakerLockedOff }"');
    expect(card).toContain(':disabled="props.alarmBusy || speakerLockedOff"');
    expect(card).toContain('.repeat-trigger.inactive:disabled');
  });
});
