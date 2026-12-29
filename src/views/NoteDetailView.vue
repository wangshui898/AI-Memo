<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getServiceRegistry } from '@/services/runtime';
import { useUiStore } from '@/stores/ui';
import { setBackHandler } from '@/utils/backHandler';
import { copyTextToClipboard } from '@/utils/clipboard';
import { formatDateTime } from '@/utils/format';
import type { QuickNote } from '@/services';
import type { Category } from '@/types/models';

const route = useRoute();
const router = useRouter();
const ui = useUiStore();
const note = ref<QuickNote | null>(null);
const categories = ref<Category[]>([]);
const loading = ref(true);
const busy = ref(false);
const error = ref('');
const categoryMenuOpen = ref(false);
const titleEditing = ref(false);
const editTitle = ref('');
const titleInputRef = ref<HTMLInputElement | null>(null);
const contentEditing = ref(false);
const editContent = ref('');
const contentInputRef = ref<HTMLTextAreaElement | null>(null);
const copyNotice = ref('');
let copyNoticeTimer: number | null = null;
let disposeBack: (() => void) | null = null;

const noteId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''));
const noteCategory = computed(() => note.value?.categoryId ? categories.value.find((category) => category.id === note.value?.categoryId) ?? null : null);
const categoryOptions = computed<Category[]>(() => {
  const options = categories.value.filter((category) => category.enabled === 1 || category.id === note.value?.categoryId);
  if (noteCategory.value && !options.some((category) => category.id === noteCategory.value?.id)) options.unshift(noteCategory.value);
  return options;
});
const readOnly = computed(() => Boolean(note.value && (note.value.deletedAt !== null || note.value.archivedAt !== null || busy.value)));
const statusText = computed(() => {
  if ((note.value?.deletedAt ?? null) !== null) return '已删除';
  if ((note.value?.archivedAt ?? null) !== null) return '已完成';
  return '进行中';
});

async function loadNote() {
  loading.value = true;
  error.value = '';
  try {
    [note.value, categories.value] = await Promise.all([
      getServiceRegistry().quickNotes.findById(noteId.value),
      getServiceRegistry().category.listAll(),
    ]);
    if (!note.value) error.value = '便签不存在或已被永久删除。';
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载便签失败。';
  } finally {
    loading.value = false;
  }
}

function showCopyNotice(message: string) {
  copyNotice.value = message;
  if (copyNoticeTimer !== null) window.clearTimeout(copyNoticeTimer);
  copyNoticeTimer = window.setTimeout(() => { copyNotice.value = ''; copyNoticeTimer = null; }, 2600);
}

async function copyNote() {
  if (!note.value) return;
  try {
    await copyTextToClipboard(note.value.content.trim() || note.value.title);
    navigator.vibrate?.(28);
    showCopyNotice('已复制便签内容');
  } catch (cause) {
    showCopyNotice(cause instanceof Error ? cause.message : '复制失败，请稍后重试。');
  }
}

async function updateNote(title: string, content: string, categoryId?: string | null): Promise<boolean> {
  if (!note.value || readOnly.value) return false;
  busy.value = true;
  error.value = '';
  try {
    const updated = await getServiceRegistry().quickNotes.update(
      note.value.id,
      title,
      content,
      categoryId !== undefined ? categoryId : note.value.categoryId,
    );
    if (!updated) throw new Error('便签不存在或已被删除。');
    note.value = updated;
    return true;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存便签失败。';
    return false;
  } finally {
    busy.value = false;
  }
}

function closeMenu() {
  categoryMenuOpen.value = false;
}

async function startTitleEdit() {
  if (!note.value || readOnly.value || titleEditing.value) return;
  closeMenu();
  editTitle.value = note.value.title;
  titleEditing.value = true;
  await nextTick();
  titleInputRef.value?.focus();
  titleInputRef.value?.select();
}

function isInsideEditor(target: EventTarget | null, selector: string): boolean {
  return target instanceof Element && Boolean(target.closest(selector));
}

function cancelEditOnOutsidePointer(event: PointerEvent) {
  if (titleEditing.value && !isInsideEditor(event.target, '.title-editor')) cancelTitleEdit();
  if (contentEditing.value && !isInsideEditor(event.target, '.content-editor')) cancelContentEdit();
}

function cancelTitleEdit() {
  titleEditing.value = false;
}

async function saveTitle() {
  if (!note.value || busy.value) return;
  const title = editTitle.value.trim();
  if (!title) { error.value = '便签主题不能为空。'; return; }
  if (title === note.value.title) { cancelTitleEdit(); return; }
  if (await updateNote(title, note.value.content)) titleEditing.value = false;
}

async function startContentEdit() {
  if (!note.value || readOnly.value || contentEditing.value) return;
  closeMenu();
  editContent.value = note.value.content;
  contentEditing.value = true;
  await nextTick();
  contentInputRef.value?.focus();
}

function cancelContentEdit() {
  contentEditing.value = false;
}

async function saveContent() {
  if (!note.value || busy.value) return;
  if (editContent.value === note.value.content) { cancelContentEdit(); return; }
  if (await updateNote(note.value.title, editContent.value)) contentEditing.value = false;
}

async function chooseCategory(categoryId: string | null) {
  closeMenu();
  if (!note.value || readOnly.value || (note.value.categoryId ?? null) === categoryId) return;
  await updateNote(note.value.title, note.value.content, categoryId);
}

async function toggleArchive() {
  if (!note.value || busy.value || note.value.deletedAt !== null) return;
  busy.value = true;
  error.value = '';
  try {
    const updated = await getServiceRegistry().quickNotes.archive(note.value.id, note.value.archivedAt === null);
    if (!updated) throw new Error('便签不存在或已被删除。');
    note.value = updated;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '更新便签状态失败。';
  } finally {
    busy.value = false;
  }
}

async function restoreNote() {
  if (!note.value || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const restored = await getServiceRegistry().quickNotes.restore(note.value.id);
    if (!restored) throw new Error('便签不存在或已经恢复。');
    note.value = restored;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '恢复便签失败。';
  } finally {
    busy.value = false;
  }
}

async function removeNote() {
  if (!note.value || busy.value || note.value.deletedAt !== null) return;
  if (!(await ui.confirm({ title: '删除便签', message: `确定删除便签“${note.value.title}”吗？删除后可在便签页左上角图标的“已删除”中恢复。`, confirmText: '删除', danger: true }))) return;
  busy.value = true;
  error.value = '';
  try {
    await getServiceRegistry().quickNotes.remove(note.value.id);
    await router.replace({ name: 'notes' });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除便签失败。';
    busy.value = false;
  }
}

onMounted(() => {
  disposeBack = setBackHandler(() => {
    if (categoryMenuOpen.value) { closeMenu(); return true; }
    if (titleEditing.value) { cancelTitleEdit(); return true; }
    if (contentEditing.value) { cancelContentEdit(); return true; }
    return false;
  });
  document.addEventListener('pointerdown', cancelEditOnOutsidePointer, true);
  void loadNote();
});
onBeforeUnmount(() => {
  disposeBack?.();
  document.removeEventListener('pointerdown', cancelEditOnOutsidePointer, true);
  if (copyNoticeTimer !== null) window.clearTimeout(copyNoticeTimer);
});
</script>

<template>
  <section class="page note-detail-page">
    <header class="detail-header">
      <button type="button" class="back-button" aria-label="返回便签列表" @click="router.push({ name: 'notes' })">‹</button>
      <h1 class="page-title">便签详情</h1>
    </header>

    <div v-if="error" class="error-banner glass-surface">{{ error }}</div>
    <div v-if="loading" class="card">正在加载…</div>

    <template v-else-if="note">
      <article class="note-editor-card" :class="{ completed: note.archivedAt !== null, deleted: note.deletedAt !== null, readonly: readOnly }">
        <div class="title-row" :class="{ editing: titleEditing }">
          <div v-if="titleEditing" class="title-editor">
            <input ref="titleInputRef" v-model="editTitle" class="inline-edit-field title-input" type="text" maxlength="60" placeholder="输入便签主题" :disabled="busy" @keydown.enter.prevent="saveTitle" @keydown.esc.prevent="cancelTitleEdit" />
            <button type="button" class="inline-cancel" :disabled="busy" @click="cancelTitleEdit">取消</button>
            <button type="button" class="inline-save" :disabled="busy" @click="saveTitle">{{ busy ? '保存中…' : '保存' }}</button>
          </div>
          <h2 v-else class="note-title-surface" :class="{ editable: !readOnly }" :role="readOnly ? undefined : 'button'" :tabindex="readOnly ? undefined : 0" :aria-label="readOnly ? note.title : `${note.title}，点击编辑主题`" @click="startTitleEdit" @keydown.enter.self="startTitleEdit">{{ note.title }}</h2>
          <div class="title-row-actions">
            <div class="category-picker" :class="{ open: categoryMenuOpen }">
              <button type="button" class="category-trigger" :disabled="readOnly" :aria-expanded="categoryMenuOpen" aria-haspopup="listbox" aria-label="选择便签分类" @click="categoryMenuOpen = !categoryMenuOpen">
                <span class="category-value"><template v-if="noteCategory"><span :style="{ color: noteCategory.color }">{{ noteCategory.icon }}</span>{{ noteCategory.name }}</template><span v-else class="muted">未分类</span></span>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
              </button>
              <Transition name="category-pop">
                <div v-if="categoryMenuOpen" class="category-menu" role="listbox" aria-label="选择分类">
                  <strong>选择分类</strong>
                  <button type="button" class="category-option" :class="{ active: !note.categoryId }" role="option" :aria-selected="!note.categoryId" @click="chooseCategory(null)"><span class="category-option-icon">📁</span><span class="category-option-name">未分类</span><svg v-if="!note.categoryId" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg></button>
                  <button v-for="option in categoryOptions" :key="option.id" type="button" class="category-option" :class="{ active: note.categoryId === option.id }" role="option" :aria-selected="note.categoryId === option.id" @click="chooseCategory(option.id)"><span class="category-option-icon" :style="{ color: option.color }">{{ option.icon }}</span><span class="category-option-name">{{ option.name }}</span><svg v-if="note.categoryId === option.id" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg></button>
                </div>
              </Transition>
            </div>
            <span class="note-status" :class="{ done: note.archivedAt !== null, deleted: note.deletedAt !== null }"><i aria-hidden="true"></i>{{ statusText }}</span>
            <button type="button" class="copy-icon-button" aria-label="复制便签内容" title="复制便签内容" @click="copyNote"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg></button>
          </div>
        </div>

        <div v-if="contentEditing" class="content-editor">
          <textarea ref="contentInputRef" v-model="editContent" class="inline-edit-field content-input" rows="8" maxlength="4000" placeholder="写下便签内容…" :disabled="busy" @keydown.esc.prevent="cancelContentEdit" />
          <div class="inline-edit-actions"><button type="button" class="inline-cancel" :disabled="busy" @click="cancelContentEdit">取消</button><button type="button" class="inline-save" :disabled="busy" @click="saveContent">{{ busy ? '保存中…' : '保存' }}</button></div>
        </div>
        <div v-else class="content-surface" :class="{ editable: !readOnly, empty: !note.content }" :role="readOnly ? undefined : 'button'" :tabindex="readOnly ? undefined : 0" :aria-label="readOnly ? '便签正文' : '点击编辑便签正文'" @click="startContentEdit" @keydown.enter.self="startContentEdit">
          <p>{{ note.content || (readOnly ? '没有正文内容' : '暂无正文内容，点击添加') }}</p>
          <svg v-if="!readOnly" class="content-edit-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 16.5-.8 3.3 3.3-.8L18.8 7.7l-2.5-2.5zM14.8 6.7l2.5 2.5" /></svg>
        </div>

        <dl class="note-meta">
          <div><dt>创建</dt><dd>{{ formatDateTime(note.createdAt) }}</dd></div>
          <div><dt>更新</dt><dd>{{ formatDateTime(note.updatedAt) }}</dd></div>
          <div><dt>完成</dt><dd>{{ note.archivedAt ? formatDateTime(note.archivedAt) : '未完成' }}</dd></div>
        </dl>
      </article>

      <div class="action-grid" :class="{ two: note.deletedAt !== null }">
        <button v-if="note.deletedAt !== null" type="button" class="button button-restore" :disabled="busy" @click="restoreNote">{{ busy ? '恢复中…' : '恢复便签' }}</button>
        <button v-else type="button" class="button button-primary" :disabled="busy" @click="toggleArchive">{{ note.archivedAt === null ? '标记完成' : '重新打开' }}</button>
        <button type="button" class="button button-secondary" @click="router.push({ name: 'notes' })">返回列表</button>
        <button v-if="note.deletedAt === null" type="button" class="button button-copy" @click="copyNote">复制</button>
        <button v-if="note.deletedAt === null" type="button" class="button button-danger" :disabled="busy" @click="removeNote">删除</button>
      </div>
    </template>

    <Teleport to="body">
      <div v-if="categoryMenuOpen" class="detail-menu-dismiss" aria-hidden="true" @pointerdown.stop @click.prevent.stop="closeMenu"></div>
      <Transition name="copy-toast"><div v-if="copyNotice" class="note-copy-toast" role="status" aria-live="polite">{{ copyNotice }}</div></Transition>
    </Teleport>
  </section>
</template>

<style scoped>
.note-detail-page { padding-bottom: calc(var(--nav-clearance) + 24px); }
.detail-header { display: flex; align-items: center; gap: 10px; margin-bottom: 13px; }
.detail-header .page-title { margin: 0; }
.back-button { width: 36px; min-height: 36px; height: auto; border: 1px solid var(--glass-border); border-radius: 12px; background: var(--glass-bg); color: var(--color-navy); font-size: calc(28px * var(--font-scale-title)); line-height: 1; cursor: pointer; box-shadow: var(--glass-shadow); }
.error-banner { margin-bottom: 12px; padding: 10px 13px; border-radius: 16px; color: var(--danger-ink); font-size: calc(13px * var(--font-scale-control)); }
.note-editor-card { position: relative; isolation: isolate; overflow: visible; padding: 18px 15px 15px; border: 1px solid var(--glass-border); border-radius: 25px; background: linear-gradient(145deg, rgba(244,248,255,.92), rgba(248,244,255,.84) 48%, rgba(237,250,247,.88)); box-shadow: 0 14px 36px rgba(38,52,96,.13), inset 0 1px 0 rgba(255,255,255,.72); backdrop-filter: blur(var(--glass-blur)) saturate(145%); -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(145%); }
[data-theme="dark"] .note-editor-card { border-color: rgba(255,255,255,.13); background: linear-gradient(145deg, rgba(21,32,58,.94), rgba(29,28,59,.92) 48%, rgba(19,44,45,.92)); box-shadow: 0 16px 40px rgba(0,0,0,.36), inset 0 1px 0 rgba(255,255,255,.08); }
.note-editor-card.deleted { opacity: .88; }
.title-row { display: flex; align-items: center; gap: 6px; padding: 3px 6px; border: 1px solid rgba(79,140,255,.1); border-radius: 14px; background: linear-gradient(135deg, rgba(79,140,255,.08), rgba(160,132,255,.055) 55%, rgba(76,190,177,.04)); box-shadow: inset 0 1px 0 rgba(255,255,255,.44); }
[data-theme="dark"] .title-row { border-color: rgba(127,166,255,.12); background: linear-gradient(135deg, rgba(79,140,255,.095), rgba(142,117,220,.07) 55%, rgba(63,153,145,.055)); box-shadow: inset 0 1px 0 rgba(255,255,255,.06); }
.title-row.editing { align-items: flex-start; flex-wrap: wrap; }
.title-row.editing .title-editor { flex: 1 0 100%; width: 100%; }
.title-row.editing .title-row-actions { margin-left: auto; }
.title-row-actions { position: relative; z-index: 2; display: flex; flex: none; align-items: center; gap: 4px; }
.note-title-surface { flex: 1; min-width: 0; margin: 0; overflow: hidden; padding: 0 4px; border: 1px solid transparent; border-radius: 10px; color: var(--color-ink); font-size: calc(20px * var(--font-scale-title)); font-weight: 750; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.note-title-surface.editable { cursor: text; }
.note-title-surface.editable:hover, .note-title-surface.editable:focus-visible { border-color: rgba(79,140,255,.24); background: rgba(255,255,255,.38); outline: 0; }
[data-theme="dark"] .note-title-surface.editable:hover, [data-theme="dark"] .note-title-surface.editable:focus-visible { background: rgba(255,255,255,.055); }
.title-editor { display: flex; flex: 1; align-items: center; gap: 5px; min-width: 0; }
.inline-edit-field { width: 100%; min-width: 0; border: 1px solid rgba(79,140,255,.74); border-radius: 12px; outline: 0; background: rgba(255,255,255,.98); color: #1c2233; caret-color: var(--accent); box-shadow: 0 0 0 3px rgba(79,140,255,.14), inset 0 1px 0 #fff; }
.inline-edit-field:focus { border-color: #4f8cff; box-shadow: 0 0 0 3px rgba(79,140,255,.2), inset 0 1px 0 #fff; }
.inline-edit-field:disabled { opacity: .7; }
.title-input { min-height: 34px; height: auto; padding: 0 9px; font-size: calc(14px * var(--font-scale-body)); font-weight: 650; }
.inline-save, .inline-cancel { display: inline-flex; align-items: center; justify-content: center; flex: none; min-width: 48px; min-height: 32px; height: auto; padding: 0 9px; border: 0; border-radius: 10px; font: inherit; font-size: calc(11px * var(--font-scale-caption)); font-weight: 700; line-height: 1; cursor: pointer; transition: transform .15s ease, opacity .15s ease; }
.inline-save { background: linear-gradient(135deg,#4f8cff,#5f7df3); color: #fff; box-shadow: 0 6px 14px rgba(79,110,247,.24); }
.inline-cancel { border: 1px solid var(--glass-border); background: var(--control-bg); color: var(--color-muted); }
.inline-save:active:not(:disabled), .inline-cancel:active:not(:disabled) { transform: scale(.94); }
.inline-save:disabled, .inline-cancel:disabled { opacity: .5; cursor: wait; }
.category-picker { position: relative; display: inline-flex; max-width: 88px; }
.category-picker.open { z-index: 46; }
.category-trigger { display: inline-flex; align-items: center; gap: 3px; min-width: 0; max-width: 100%; min-height: 29px; height: auto; padding: 0 7px; border: 1px solid rgba(79,110,247,.2); border-radius: 999px; background: var(--control-bg); color: var(--color-ink); font: inherit; font-size: calc(10px * var(--font-scale-caption)); font-weight: 650; line-height: 1; cursor: pointer; }
.category-trigger:disabled { opacity: .58; cursor: default; }
.category-value { display: inline-flex; align-items: center; gap: 3px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.category-trigger svg { flex: none; width: 12px; height: 12px; fill: none; stroke: var(--color-muted); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform .15s ease; }
.category-trigger[aria-expanded="true"] svg { transform: rotate(180deg); }
.note-status { display: inline-flex; align-items: center; gap: 4px; flex: none; min-height: 29px; height: auto; padding: 0 7px; border-radius: 999px; background: rgba(16,155,128,.12); color: #0f8d76; font-size: calc(10px * var(--font-scale-caption)); font-weight: 700; white-space: nowrap; }
.note-status i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.note-status.done { background: rgba(79,140,255,.12); color: #4f75d9; }
.note-status.deleted { background: var(--danger-surface); color: var(--danger-ink); }
.copy-icon-button { display: grid; place-items: center; flex: none; width: 30px; height: 30px; padding: 0; border: 1px solid rgba(79,110,247,.2); border-radius: 10px; background: rgba(79,110,247,.09); color: #5774c9; cursor: pointer; transition: transform .15s ease, background .15s ease; }
.copy-icon-button svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.copy-icon-button:active { transform: scale(.9); background: rgba(79,110,247,.17); }
[data-theme="dark"] .copy-icon-button { border-color: rgba(127,166,255,.22); background: rgba(127,166,255,.12); color: #b9cdf7; }
.content-surface { position: relative; min-height: 172px; margin-top: 13px; padding: 14px 34px 16px 14px; border: 1px solid rgba(79,110,247,.11); border-radius: 18px; background: linear-gradient(155deg, rgba(255,255,255,.58), rgba(239,246,255,.34) 54%, rgba(244,240,255,.3)); box-shadow: inset 0 1px 0 rgba(255,255,255,.55), 0 7px 18px rgba(38,52,96,.055); }
.content-surface.editable { cursor: text; transition: border-color .15s ease, background .15s ease, box-shadow .15s ease; }
.content-surface.editable:hover, .content-surface.editable:focus-visible { border-color: rgba(79,140,255,.34); background: rgba(255,255,255,.66); box-shadow: inset 0 1px 0 #fff, 0 8px 20px rgba(79,110,247,.09); outline: 0; }
[data-theme="dark"] .content-surface { border-color: rgba(127,166,255,.13); background: linear-gradient(155deg, rgba(255,255,255,.075), rgba(127,166,255,.045) 54%, rgba(162,139,255,.035)); box-shadow: inset 0 1px 0 rgba(255,255,255,.07), 0 7px 18px rgba(0,0,0,.12); }
.content-surface p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--color-ink); font-size: calc(14.5px * var(--font-scale-body)); line-height: 1.82; }
.content-surface.empty p { color: var(--color-muted); }
.content-edit-mark { position: absolute; top: 11px; right: 11px; width: 15px; height: 15px; fill: none; stroke: var(--color-muted); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; opacity: .52; }
.content-editor { display: flex; flex-direction: column; gap: 7px; margin-top: 13px; }
.content-input { display: block; min-height: 172px; max-height: 320px; padding: 12px 13px; resize: vertical; font-size: calc(14.5px * var(--font-scale-body)); line-height: 1.75; }
.inline-edit-actions { display: flex; justify-content: flex-end; gap: 6px; }
.note-meta { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 6px; margin: 12px 0 0; }
.note-meta > div { min-width: 0; padding: 8px 7px; border: 1px solid rgba(79,110,247,.09); border-radius: 11px; background: rgba(255,255,255,.28); text-align: center; }
[data-theme="dark"] .note-meta > div { border-color: rgba(127,166,255,.1); background: rgba(255,255,255,.045); }
.note-meta dt { margin-bottom: 2px; color: var(--color-muted); font-size: calc(8.5px * var(--font-scale-caption)); }
.note-meta dd { margin: 0; overflow: hidden; color: var(--color-ink); font-size: calc(9px * var(--font-scale-caption)); font-variant-numeric: tabular-nums; text-overflow: ellipsis; white-space: nowrap; }
.category-menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 2; display: flex; flex-direction: column; gap: 2px; width: max-content; min-width: 150px; max-width: min(72vw,220px); max-height: 206px; padding: 6px; overflow-y: auto; overscroll-behavior: contain; border: 1px solid var(--glass-border); border-radius: 14px; background: linear-gradient(145deg,#eef4ff 0%,#f6f2ff 52%,#eaf8f7 100%); box-shadow: 0 12px 28px rgba(38,52,96,.2); }
[data-theme="dark"] .category-menu { background: linear-gradient(145deg,#0f172a 0%,#151c32 52%,#112124 100%); }
.category-menu > strong { padding: 3px 6px 4px; color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); font-weight: 600; }
.category-option { display: flex; align-items: center; gap: 7px; min-height: 32px; padding: 5px 7px; border: 0; border-radius: 9px; background: transparent; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); text-align: left; cursor: pointer; }
.category-option.active { background: rgba(79,110,247,.11); color: var(--accent); font-weight: 650; }
.category-option-icon { display: grid; place-items: center; flex: none; width: 20px; min-height: 20px; height: auto; border-radius: 6px; background: var(--control-bg); font-size: calc(13px * var(--font-scale-control)); }
.category-option-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.category-option > svg { flex: none; width: 13px; height: 13px; fill: none; stroke: var(--accent); stroke-width: 2.1; stroke-linecap: round; stroke-linejoin: round; }
.category-pop-enter-active, .category-pop-leave-active { transition: opacity .12s ease, transform .14s ease; transform-origin: top right; }
.category-pop-enter-from, .category-pop-leave-to { opacity: 0; transform: translateY(-4px) scale(.97); }
.detail-menu-dismiss { position: fixed; inset: 0; z-index: 44; background: transparent; touch-action: none; }
.note-copy-toast { position: fixed; top: calc(var(--safe-top) + 72px); left: 50%; z-index: 72; width: max-content; max-width: calc(100vw - 32px); padding: 9px 15px; border: 1px solid rgba(255,255,255,.82); border-radius: 999px; background: linear-gradient(145deg,rgba(238,244,255,.985),rgba(246,242,255,.985) 52%,rgba(234,248,247,.985)); box-shadow: 0 12px 30px rgba(38,52,96,.22); color: #2f6f65; font-size: calc(12px * var(--font-scale-control)); font-weight: 650; text-align: center; pointer-events: none; transform: translateX(-50%); }
[data-theme="dark"] .note-copy-toast { border-color: rgba(255,255,255,.14); background: linear-gradient(145deg,rgba(15,23,42,.985),rgba(21,28,50,.985) 52%,rgba(17,33,36,.985)); color: #7de4cf; }
.copy-toast-enter-active, .copy-toast-leave-active { transition: opacity .16s ease, transform .18s ease; }
.copy-toast-enter-from, .copy-toast-leave-to { opacity: 0; transform: translate(-50%,-7px) scale(.96); }
.muted { color: var(--color-muted); }
.action-grid { display: grid; grid-template-columns: 1.12fr 1fr .72fr .78fr; gap: 9px; margin-top: 14px; }
.action-grid.two { grid-template-columns: 1.2fr 1fr; }
.button { display: flex; align-items: center; justify-content: center; min-height: 42px; padding: 9px 10px; border: 1px solid var(--glass-border); border-radius: 14px; font: inherit; font-size: calc(12.5px * var(--font-scale-control)); font-weight: 650; cursor: pointer; box-shadow: var(--glass-shadow); transition: transform .15s ease, opacity .15s ease; }
.button:active:not(:disabled) { transform: scale(.96); }
.button:disabled { opacity: .55; cursor: wait; }
.button-primary { border-color: transparent; background: var(--accent); color: #fff; box-shadow: 0 8px 20px rgba(79,110,247,.24); }
.button-secondary { background: var(--glass-bg-strong); color: var(--color-ink); }
.button-copy { border-color: rgba(79,110,247,.24); background: rgba(79,110,247,.1); color: #5774c9; }
.button-danger { border-color: rgba(224,98,107,.25); background: var(--danger-surface); color: var(--danger-ink); }
.button-restore { border-color: rgba(16,155,128,.28); background: rgba(16,155,128,.14); color: #0f8d76; }
@media (max-width: 390px) { .note-title-surface { font-size: calc(18px * var(--font-scale-heading)); } .category-picker { max-width: 74px; } .title-row-actions { gap: 3px; } .note-editor-card { padding-left: 12px; padding-right: 12px; } }
@media (prefers-reduced-motion: reduce) { .category-trigger svg, .category-pop-enter-active, .category-pop-leave-active, .copy-toast-enter-active, .copy-toast-leave-active { transition: none; } }
</style>
