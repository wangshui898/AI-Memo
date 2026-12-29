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
    expect(memoDetail).toContain("document.addEventListener('pointerdown', cancelEditOnOutsidePointer, true);");
    expect(memoDetail).toContain('>取消</button>');
    expect(memoDetail).toContain('aria-hidden="true">🕒</span>计划时间');
    expect(memoDetail).toContain('aria-hidden="true">⏰</span>提醒时间');
    expect(memoDetail).toContain('.time-card-head .reminder-offset { color: var(--upcoming-accent);');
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
    expect(noteDetail).toContain("document.addEventListener('pointerdown', cancelEditOnOutsidePointer, true);");
    expect(noteDetail).not.toContain('paper-glow');
    expect(noteDetail).toContain('.title-row { display: flex; align-items: center; gap: 6px; padding: 3px 6px; border: 1px solid rgba(79,110,247,.1); border-radius: 15px; background: linear-gradient(155deg, rgba(255,255,255,.42)');
    expect(noteDetail).toContain('class="button button-copy" @click="copyNote">复制</button>');
    expect(notesTemplate).toContain('@click="activateDeletedHistory(note)"');
  });

  it('keeps closed repeat controls visible as disabled and only locks the speaker for a closed non-repeating alarm', () => {
    const card = read('src/components/MemoCard.vue');
    const alarmView = read('src/views/AlarmView.vue');
    const styles = read('src/styles/main.css');

    expect(card).toContain('const showRepeatControl = computed(() => props.memo.status === \'active\' && props.memo.scheduledAt !== null && props.memo.reminderStatus !== null);');
    expect(card).toContain('const repeatDisabled = computed(() => !alarmVisualOn.value || Boolean(props.repeatBusy));');
    expect(card).toContain('const speakerLockedOff = computed(() => reminderClosed.value && currentRepeatRule.value === null);');
    expect(card).toContain(':class="{ active: alarmVisualOn, locked: speakerLockedOff }"');
    expect(card).toContain(':disabled="props.alarmBusy || speakerLockedOff"');
    expect(card).toContain('.repeat-trigger.inactive:disabled');
    const repeatTriggerStyle = card.split('\n').find((line) => line.startsWith('.repeat-trigger {')) ?? '';
    expect(repeatTriggerStyle).toContain('border: 1px solid var(--soft-purple-border)');
    expect(repeatTriggerStyle).toContain('background: var(--soft-purple-surface)');
    expect(repeatTriggerStyle).toContain('color: var(--soft-purple-accent)');
    expect(repeatTriggerStyle).toContain('font-weight: 650');
    expect(repeatTriggerStyle).not.toContain('linear-gradient');
    expect(repeatTriggerStyle).not.toContain('inset');
    expect(card).not.toMatch(/\[data-theme="dark"\] \.repeat-trigger \{[^}]*linear-gradient/);
    const alarmCountStyle = alarmView.split('\n').find((line) => line.startsWith('.alarm-count-select {')) ?? '';
    expect(alarmCountStyle).toContain('border-color: var(--soft-purple-border)');
    expect(alarmCountStyle).toContain('background: var(--soft-purple-surface)');
    expect(alarmCountStyle).toContain('color: var(--soft-purple-accent)');
    expect(alarmCountStyle).not.toContain('linear-gradient');
    expect(alarmCountStyle).not.toContain('inset');
    expect(alarmView).toContain('background: var(--soft-purple-menu)');
    expect(alarmView).toContain('.alarm-ring-option.active { border-color: var(--soft-purple-border); background: var(--soft-purple-surface-strong); color: var(--soft-purple-accent)');
    expect(styles).toContain('--soft-purple-accent: #6554bf');
    expect(styles).toContain('--soft-purple-accent: #c9c0ff');
    expect(styles).toContain('--soft-purple-menu: linear-gradient(145deg, #f5f1ff 0%, #efe9ff 54%, #f5efff 100%)');
  });

  it('uses scrollable hour and minute wheels while preserving the 00/15/30/45 minute shortcuts', () => {
    const picker = read('src/components/GlassDateTimePicker.vue');
    const template = templateOf('src/components/GlassDateTimePicker.vue');

    expect(template.match(/class="wheel-column"/g)).toHaveLength(2);
    expect(template).toContain('class="minute-presets"');
    expect(template).toContain('@click="setMinute(minute)"');
    expect(template).not.toContain('wheel-labels');
    expect(template).not.toContain('上一小时');
    expect(template).not.toContain('下一小时');
    expect(template).not.toContain('上一分钟');
    expect(template).not.toContain('下一分钟');
    expect(picker).toContain('@scroll.passive="syncHourWheel"');
    expect(picker).toContain('@scroll.passive="syncMinuteWheel"');
    expect(picker).toContain('scroll-snap-type: y mandatory');
    expect(picker).toContain('if (!element || wheelIsProgrammatic(element)) return;');
    expect(picker).toContain('wheelOpening = true;');
    expect(picker).toContain('await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));');
    expect(picker).toContain('if (!wheelActive || !open.value || session !== wheelOpenSession) return;');
    expect(picker).toContain('shouldIgnoreWheelScroll(wheelTargets.get(element)?.locked === true, wheelOpening)');
    expect(picker).toContain('if (wheelOpening) return;');
    expect(picker).toContain('element.scrollTo({ top: target, left: 0 })');
    expect(picker).toContain('window.setTimeout(pin, 220);');
    expect(picker).toContain('if (!wheelActive || targetState?.token !== token || !targetState.locked) return;');
    expect(picker).toContain('wheelScrollTarget(option.offsetTop, option.offsetHeight, element.clientHeight)');
    expect(picker).toContain('const center = element.scrollTop + element.clientHeight / 2;');
    expect(picker).toContain('wheelTargets.set(element, { token, locked: true });');
    expect(picker).toContain('@pointerdown.passive="releaseHourWheelLock"');
    expect(picker).toContain('@pointerdown.passive="releaseMinuteWheelLock"');
    expect(picker).not.toContain('getBoundingClientRect');
    expect(picker).toContain('const hour = closestWheelIndex(element);');
    expect(picker).toContain('const minute = closestWheelIndex(element);');
    expect(picker).not.toContain('index * WHEEL_ITEM_HEIGHT');
    expect(picker).toContain('exactMinutePreset(draft.value.getMinutes())');
    expect(template).toContain(':class="{ active: activeMinutePreset === minute }"');
  });
});
