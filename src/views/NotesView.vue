<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import TopBar from '@/components/TopBar.vue';
import { useLongPressReorder } from '@/composables/useLongPressReorder';
import { getServiceRegistry } from '@/services/runtime';
import { setBackHandler } from '@/utils/backHandler';
import { useUiStore } from '@/stores/ui';
import { formatCreatedAt } from '@/utils/format';
import type { QuickNote } from '@/services';

const ui = useUiStore();
const notes = ref<QuickNote[]>([]);
const search = ref('');
const loading = ref(true);
const archivedView = ref(false);
const showForm = ref(false);
const title = ref('');
const content = ref('');
const error = ref('');
const selected = ref<QuickNote | null>(null);
const editTitle = ref('');
const editContent = ref('');
const detailError = ref('');
const listRef = ref<HTMLElement | null>(null);

const visibleNotes = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return notes.value;
  return notes.value.filter((note) => `${note.title} ${note.content}`.toLowerCase().includes(keyword));
});

async function load() {
  loading.value = true;
  try { notes.value = await getServiceRegistry().quickNotes.list(archivedView.value); }
  finally { loading.value = false; }
}

async function toggleArchiveView() {
  archivedView.value = !archivedView.value;
  selected.value = null;
  await load();
}

async function addNote() {
  error.value = '';
  try {
    await getServiceRegistry().quickNotes.create(title.value, content.value);
    title.value = ''; content.value = ''; showForm.value = false;
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '添加便签失败。'; }
}

function openEdit(note: QuickNote) {
  selected.value = note;
  editTitle.value = note.title;
  editContent.value = note.content;
  detailError.value = '';
}

async function saveEdit() {
  if (!selected.value) return;
  detailError.value = '';
  try {
    const updated = await getServiceRegistry().quickNotes.update(selected.value.id, editTitle.value, editContent.value);
    if (updated) selected.value = updated;
    await load();
  } catch (cause) { detailError.value = cause instanceof Error ? cause.message : '保存失败。'; }
}

async function archiveSelected() {
  if (!selected.value) return;
  const target = selected.value.archivedAt === null;
  await getServiceRegistry().quickNotes.archive(selected.value.id, target);
  selected.value = null;
  await load();
}

async function removeSelected() {
  if (!selected.value) return;
  if (!(await ui.confirm({ title: '删除便签', message: '确定删除这条便签？删除后无法恢复。', confirmText: '删除', danger: true }))) return;
  await getServiceRegistry().quickNotes.remove(selected.value.id);
  selected.value = null;
  await load();
}

const { draggingIndex, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClickCapture } = useLongPressReorder(
  listRef,
  '.note-row',
  async (from, to) => {
    const ids = visibleNotes.value.map((item) => item.id);
    const [moved] = ids.splice(from, 1);
    if (!moved) return;
    ids.splice(to, 0, moved);
    await getServiceRegistry().quickNotes.reorder(ids);
    await load();
  },
);

async function togglePin(note: QuickNote) {
  await getServiceRegistry().quickNotes.setPinned(note.id, note.pinnedAt === null);
  await load();
}

async function archiveCard(note: QuickNote) {
  await getServiceRegistry().quickNotes.archive(note.id, note.archivedAt === null);
  await load();
}

async function deleteCard(note: QuickNote) {
  if (!(await ui.confirm({ title: '删除便签', message: `确定删除便签“${note.title}”吗？删除后无法恢复。`, confirmText: '删除', danger: true }))) return;
  await getServiceRegistry().quickNotes.remove(note.id);
  await load();
}
let disposeBack: (() => void) | null = null;
onMounted(() => {
  disposeBack = setBackHandler(() => {
    if (selected.value) { selected.value = null; return true; }
    if (showForm.value) { showForm.value = false; return true; }
    if (archivedView.value) { archivedView.value = false; void load(); return true; }
    return false;
  });
  void load();
});
onBeforeUnmount(() => disposeBack?.());
</script>

<template>
  <section class="page notes-page">
    <TopBar v-model="search" compact placeholder="搜索便签" />

    <div class="notes-toolbar">
      <button type="button" class="archive-toggle glass-surface" :class="{ active: archivedView }" :aria-pressed="archivedView" :title="archivedView ? '返回便签' : '查看归档'" @click="toggleArchiveView">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        <span>归档</span>
      </button>
      <button type="button" class="add-note glass-surface" @click="showForm = true">
        <span class="plus"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13" /></svg></span>
        <span>新便签</span>
      </button>
    </div>

    <div v-if="archivedView" class="archive-caption">已归档便签</div>

    <div v-if="loading" class="glass-empty glass-surface">正在加载便签…</div>
    <div v-else-if="visibleNotes.length === 0" class="glass-empty glass-surface">{{ archivedView ? '还没有归档的便签。' : '还没有便签，写下第一条主题和内容吧。' }}</div>
    <div v-else class="note-list" ref="listRef" @click.capture="onClickCapture">
      <article
        v-for="(note, index) in visibleNotes"
        :key="note.id"
        class="note-row glass-surface"
        :class="{ dragging: draggingIndex === index, pinned: note.pinnedAt !== null }"
        role="button"
        tabindex="0"
        @click="openEdit(note)"
        @keydown.enter="openEdit(note)"
        @pointerdown="onPointerDown($event, index)"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
      >
        <span class="reorder-handle" data-reorder-handle aria-hidden="true" title="长按拖动排序">
          <svg viewBox="0 0 24 24"><circle cx="9" cy="7" r="1.5" /><circle cx="15" cy="7" r="1.5" /><circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" /><circle cx="9" cy="17" r="1.5" /><circle cx="15" cy="17" r="1.5" /></svg>
        </span>
        <div class="note-main"><div class="note-head"><h2>{{ note.title }}</h2><time class="note-time" :datetime="new Date(note.updatedAt).toISOString()">{{ formatCreatedAt(note.updatedAt) }}</time></div><p>{{ note.content || '没有正文内容' }}</p></div>
        <div class="note-actions">
          <button v-if="archivedView" type="button" class="note-text-action return" aria-label="移除归档并返回便签" @pointerdown.stop @click.stop="archiveCard(note)">返回</button>
          <template v-else>
            <button type="button" class="note-text-action pin" :class="{ active: note.pinnedAt !== null }" :aria-label="note.pinnedAt !== null ? '取消置顶便签' : '置顶便签'" @pointerdown.stop @click.stop="togglePin(note)">{{ note.pinnedAt !== null ? '已置顶' : '置顶' }}</button>
            <button type="button" class="note-action archive" aria-label="归档便签" @pointerdown.stop @click.stop="archiveCard(note)"><svg viewBox="0 0 24 24"><path d="M4 7h16v13H4zM3 4h18v3H3zM9 11h6" /></svg></button>
          </template>
          <button type="button" class="note-action delete" aria-label="删除便签" @pointerdown.stop @click.stop="deleteCard(note)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10.5v6M14 10.5v6" /></svg></button>
        </div>
      </article>
    </div>

    <div v-if="showForm" class="modal-mask" @click.self="showForm = false">
      <form class="glass-modal note-modal" @submit.prevent="addNote">
        <h2>新建便签</h2>
        <div v-if="error" class="form-error">{{ error }}</div>
        <label><span>主题</span><input v-model="title" type="text" maxlength="60" placeholder="给便签起个主题" autofocus /></label>
        <label><span>内容</span><textarea v-model="content" rows="6" placeholder="写下你想记住的内容…"></textarea></label>
        <div class="modal-actions"><button type="button" class="glass-button" @click="showForm = false">取消</button><button type="submit" class="glass-button primary">保存便签</button></div>
      </form>
    </div>

    <div v-if="selected" class="note-edit glass-surface">
      <div class="note-edit-head"><h2>编辑便签</h2><button type="button" class="close-button" @click="selected = null">×</button></div>
      <div v-if="detailError" class="form-error">{{ detailError }}</div>
      <label><span>主题</span><input v-model="editTitle" type="text" maxlength="60" /></label>
      <label><span>内容</span><textarea v-model="editContent" rows="9"></textarea></label>
      <div class="detail-actions">
        <button type="button" class="glass-button" @click="selected = null">取消</button>
        <button type="button" class="glass-button primary" @click="saveEdit">保存</button>
        <button type="button" class="glass-button" @click="archiveSelected">{{ selected.archivedAt === null ? '归档' : '取消归档' }}</button>
        <button type="button" class="glass-button danger" @click="removeSelected">删除</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.notes-page { padding-top: calc(var(--safe-top) + 12px); padding-bottom: calc(var(--nav-clearance) + 24px); }
.notes-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.add-note { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 34px; padding: 6px 12px; border-radius: 999px; color: var(--accent); font-size: 12.5px; font-weight: 650; cursor: pointer; }
.plus { display: grid; place-items: center; width: 16px; height: 16px; color: currentColor; }
.plus svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2.15; stroke-linecap: round; }
.archive-toggle { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; gap: 5px; min-height: 34px; border: 1px solid var(--glass-border); border-radius: 999px; padding: 0 11px; background: var(--glass-bg); box-shadow: var(--glass-shadow); color: var(--color-muted); font-size: 12.5px; font-weight: 550; cursor: pointer; backdrop-filter: blur(var(--glass-blur)) saturate(140%); -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(140%); }
.archive-toggle svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.85; stroke-linecap: round; }
.archive-toggle.active { color: var(--accent); font-weight: 650; background: rgba(79, 110, 247, .1) !important; }
.archive-caption { margin: -1px 2px 8px; color: var(--color-muted); font-size: 11.5px; }
.glass-empty { padding: 26px 16px; border-radius: 20px; color: var(--color-muted); text-align: center; font-size: 13px; }
.note-list { display: flex; flex-direction: column; gap: 8px; }
.note-row { display: flex; align-items: center; gap: 7px; padding: 10px 11px 10px 9px !important; border-radius: 18px !important; cursor: pointer; transition: transform .16s ease, opacity .16s ease, border-color .16s ease; touch-action: pan-y; user-select: none; }
.note-row.dragging { opacity: .55; transform: scale(.985); box-shadow: 0 12px 30px rgba(79,140,255,.24); }
.note-row.pinned { border-color: rgba(79,140,255,.32) !important; }
.note-row:active { transform: scale(.99); }
.note-main { flex: 1; min-width: 0; }
.note-head { display: flex; align-items: baseline; gap: 7px; min-width: 0; margin-bottom: 2px; }
.note-main h2 { flex: 1; min-width: 0; margin: 0; overflow: hidden; color: var(--color-ink); font-size: 15px; font-weight: 700; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.note-time { flex: none; color: var(--color-muted); font-size: 9.5px; line-height: 1.2; opacity: .82; white-space: nowrap; }
.note-main p { margin: 0; overflow: hidden; color: var(--color-muted); font-size: 12.5px; line-height: 1.4; text-overflow: ellipsis; white-space: nowrap; }
.note-actions { display: flex; align-items: center; gap: 3px; flex: 0 0 auto; }
.note-action { display: grid; place-items: center; width: 27px; height: 27px; border: 0; border-radius: 9px; background: var(--control-bg); cursor: pointer; transition: transform .15s ease, background .15s ease; }
.note-action:active { transform: scale(.92); }
.note-action svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.note-text-action { flex: none; height: 27px; padding: 0 8px; border: 1px solid var(--glass-border); border-radius: 999px; background: var(--control-bg); color: var(--color-muted); font-size: 11px; font-weight: 550; line-height: 1; cursor: pointer; transition: transform .15s ease, background .15s ease; }
.note-text-action:active { transform: scale(.94); }
.note-text-action.pin.active { background: rgba(79, 140, 255, .14); color: var(--accent); font-weight: 650; }
.note-text-action.return { border-color: rgba(16, 155, 128, .25); background: rgba(16, 155, 128, .14); color: #0f9b82; font-weight: 650; }
.note-action.archive { color: #7c6ccf; }
.note-action.delete { color: var(--danger); background: var(--danger-surface); }
[data-theme="dark"] .note-action.archive { color: #b9adff; }
[data-theme="dark"] .note-text-action.return { color: #6fd8c4; }
.note-edit { display: flex; flex-direction: column; gap: 12px; padding: 18px; border-radius: 24px; }
.note-edit-head { display: flex; align-items: center; justify-content: space-between; }
.note-edit-head h2 { margin: 0; color: var(--color-ink); font-size: 19px; }
.note-edit label { display: flex; flex-direction: column; gap: 6px; color: var(--color-ink); font-size: 13px; font-weight: 600; }
.note-edit input, .note-edit textarea { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; padding: 11px 12px; background: rgba(255,255,255,.55); color: var(--color-ink); font: inherit; font-weight: 400; outline: 0; }
.modal-mask { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 18px; background: rgba(30, 41, 59, .32); backdrop-filter: blur(8px); }
.glass-modal { width: min(100%, 430px); max-height: 88vh; overflow-y: auto; padding: 20px; border: 1px solid var(--glass-border); border-radius: 26px; background: var(--glass-bg-strong); backdrop-filter: blur(28px); box-shadow: var(--glass-shadow); }
.glass-modal h2 { margin: 0 0 14px; color: var(--color-ink); }
.glass-modal label { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; color: var(--color-ink); font-size: 13px; font-weight: 600; }
.glass-modal input, .glass-modal textarea { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; padding: 11px 12px; background: rgba(255,255,255,.55); color: var(--color-ink); font: inherit; font-weight: 400; outline: 0; }
.form-error { margin-bottom: 10px; padding: 8px 10px; border-radius: 10px; background: rgba(254,226,226,.8); color: #b42318; font-size: 12px; }
.modal-actions { display: flex; justify-content: flex-end; gap: 9px; }
.detail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.detail-head h2 { margin: 0; font-size: 20px; }
.close-button { border: 0; background: transparent; color: var(--color-muted); font-size: 25px; cursor: pointer; }
.detail-content { min-height: 90px; margin: 12px 0 16px; white-space: pre-wrap; color: var(--color-ink); line-height: 1.75; font-size: 14px; }
.detail-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 14px; }
.glass-button { border: 1px solid var(--glass-border); border-radius: 13px; padding: 9px 15px; background: rgba(255,255,255,.55); color: var(--color-ink); cursor: pointer; }
.glass-button.primary { border-color: transparent; background: var(--accent); color: #fff; }
.glass-button.danger { border-color: rgba(244,143,152,.4); background: rgba(255,238,240,.72); color: #b42318; }
</style>
