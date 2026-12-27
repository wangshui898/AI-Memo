<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import HistoryDeleteButton from '@/components/HistoryDeleteButton.vue';
import GlassOptionPicker from '@/components/GlassOptionPicker.vue';
import TopBar from '@/components/TopBar.vue';
import { useLongPressReorder } from '@/composables/useLongPressReorder';
import { getServiceRegistry } from '@/services/runtime';
import { setBackHandler } from '@/utils/backHandler';
import { useUiStore } from '@/stores/ui';
import { formatCreatedAt } from '@/utils/format';
import { copyTextToClipboard } from '@/utils/clipboard';
import { NOTE_SWIPE_REVEAL_WIDTH, noteSwipeOffset, shouldOpenNoteSwipe } from '@/utils/noteSwipe';
import type { QuickNote } from '@/services';
import type { Category } from '@/types/models';

const ui = useUiStore();
const router = useRouter();
const notes = ref<QuickNote[]>([]);
const completedNotes = ref<QuickNote[]>([]);
const deletedNotes = ref<QuickNote[]>([]);
const categories = ref<Category[]>([]);
const search = ref('');
const loading = ref(true);
const recordsOpen = ref(false);
const recordCategoryFilter = ref('all');
const showForm = ref(false);
const title = ref('');
const content = ref('');
const formCategoryId = ref('');
const error = ref('');
const completedClearing = ref(false);
const recordsError = ref('');
const recordBusyId = ref<string | null>(null);
const batchMode = ref(false);
const selectedDeletedIds = ref<string[]>([]);
const batchBusy = ref(false);
const copyNotice = ref('');
const openSwipeId = ref<string | null>(null);
const swipeDrag = ref<{ id: string; offset: number } | null>(null);
let swipeTrack: { id: string; pointerId: number; startX: number; startY: number; baseOffset: number; axis: 'x' | null } | null = null;
let swipeSuppressClick = false;
let swipeSuppressTimer: number | null = null;
let copyNoticeTimer: number | null = null;
const listRef = ref<HTMLElement | null>(null);

const visibleNotes = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return notes.value;
  return notes.value.filter((note) => `${note.title} ${note.content}`.toLowerCase().includes(keyword));
});
const categoryMap = computed(() => new Map(categories.value.map((category) => [category.id, category])));
const categoryPickerOptions = computed(() => [
  { value: '', label: '未分类', icon: '📁', description: '不归入任何分类' },
  ...categories.value.filter((category) => category.enabled === 1).map((category) => ({
    value: category.id, label: category.name, icon: category.icon || '📁', description: category.description || '便签分类',
  })),
]);
function matchesRecordFilter(note: QuickNote): boolean {
  const categoryMatches = recordCategoryFilter.value === 'all'
    || (recordCategoryFilter.value === 'uncategorized' ? note.categoryId === null : note.categoryId === recordCategoryFilter.value);
  if (!categoryMatches) return false;
  const keyword = search.value.trim().toLowerCase();
  return !keyword || `${note.title} ${note.content}`.toLowerCase().includes(keyword);
}
const visibleCompleted = computed(() => completedNotes.value.filter(matchesRecordFilter));
const visibleDeleted = computed(() => deletedNotes.value.filter(matchesRecordFilter));
const recordCount = computed(() => visibleCompleted.value.length + visibleDeleted.value.length);
const allDeletedSelected = computed(() => visibleDeleted.value.length > 0 && visibleDeleted.value.every((note) => selectedDeletedIds.value.includes(note.id)));

watch([recordCategoryFilter, search], () => {
  if (batchMode.value) exitBatchDeleteMode();
});
watch(() => deletedNotes.value.map((note) => note.id), (ids) => {
  if (batchMode.value) selectedDeletedIds.value = selectedDeletedIds.value.filter((id) => ids.includes(id));
});

function categoryFor(note: QuickNote): Category | null {
  return note.categoryId ? categoryMap.value.get(note.categoryId) ?? null : null;
}

function recordDetail(note: QuickNote, kind: 'completed' | 'deleted'): string {
  const timestamp = kind === 'completed' ? note.archivedAt ?? note.updatedAt : note.deletedAt ?? note.updatedAt;
  const status = kind === 'deleted' && note.archivedAt !== null ? '原已完成 · ' : '';
  return `${status}${formatCreatedAt(timestamp)} · ${note.content.trim() || '没有正文内容'}`;
}

async function load() {
  loading.value = true;
  try {
    [notes.value, completedNotes.value, deletedNotes.value, categories.value] = await Promise.all([
      getServiceRegistry().quickNotes.list(false),
      getServiceRegistry().quickNotes.list(true),
      getServiceRegistry().quickNotes.listDeleted(),
      getServiceRegistry().category.listAll(),
    ]);
    if (recordCategoryFilter.value !== 'all' && recordCategoryFilter.value !== 'uncategorized'
      && !categories.value.some((category) => category.id === recordCategoryFilter.value)) {
      recordCategoryFilter.value = 'all';
    }
  }
  finally { loading.value = false; }
}

async function toggleRecordsView() {
  closeNoteSwipe();
  if (recordsOpen.value) {
    closeRecords();
    return;
  }
  recordsOpen.value = true;
  recordsError.value = '';
  await load();
}

function closeRecords() {
  if (batchBusy.value) return;
  exitBatchDeleteMode();
  recordsOpen.value = false;
}

async function addNote() {
  error.value = '';
  try {
    await getServiceRegistry().quickNotes.create(title.value, content.value, null, formCategoryId.value || null);
    title.value = ''; content.value = ''; formCategoryId.value = ''; showForm.value = false;
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '添加便签失败。'; }
}

function openDetail(note: QuickNote) {
  void router.push({ name: 'note-detail', params: { id: note.id } });
}

const { draggingIndex, armedIndex, dropIndex, dragOffsetY, itemOffsets, onPointerDown, onClickCapture } = useLongPressReorder(
  listRef,
  '.note-row',
  async (from, to) => {
    const ids = visibleNotes.value.map((item) => item.id);
    const [moved] = ids.splice(from, 1);
    if (!moved) return;
    ids.splice(to, 0, moved);
    const previous = notes.value;
    if (!search.value.trim()) {
      const byId = new Map(previous.map((note) => [note.id, note]));
      notes.value = ids.map((id) => byId.get(id)).filter((note): note is QuickNote => Boolean(note));
    }
    try {
      await getServiceRegistry().quickNotes.reorder(ids);
      await load();
    } catch (cause) {
      notes.value = previous;
      error.value = cause instanceof Error ? cause.message : '调整便签顺序失败。';
    }
  },
  { delay: 600 },
);

function closeNoteSwipe() {
  openSwipeId.value = null;
  swipeDrag.value = null;
  swipeTrack = null;
}

function suppressNoteSwipeClick() {
  swipeSuppressClick = true;
  if (swipeSuppressTimer !== null) window.clearTimeout(swipeSuppressTimer);
  swipeSuppressTimer = window.setTimeout(() => { swipeSuppressClick = false; swipeSuppressTimer = null; }, 120);
}

function noteRowStyle(note: QuickNote, index: number): Record<string, string> | undefined {
  const swipeX = swipeDrag.value?.id === note.id
    ? swipeDrag.value.offset
    : openSwipeId.value === note.id ? -NOTE_SWIPE_REVEAL_WIDTH : 0;
  let offsetY = 0;
  let scale = '';
  if (draggingIndex.value === index) {
    offsetY = dragOffsetY.value;
    scale = ' scale(1.02)';
  } else if (itemOffsets.value[index] !== undefined) {
    offsetY = itemOffsets.value[index]!;
  }
  if (swipeX === 0 && offsetY === 0 && !scale) return undefined;
  return { transform: `translate3d(${swipeX}px, ${offsetY}px, 0)${scale}` };
}

function onNotePointerDown(event: PointerEvent, note: QuickNote, index: number) {
  onPointerDown(event, index);
  const target = event.target as Element | null;
  if ((event.pointerType === 'mouse' && event.button !== 0)
    || target?.closest('button, input, textarea, select, [data-reorder-handle]')
    || draggingIndex.value !== null || armedIndex.value !== null) return;
  swipeDrag.value = null;
  swipeTrack = {
    id: note.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
    baseOffset: openSwipeId.value === note.id ? -NOTE_SWIPE_REVEAL_WIDTH : 0, axis: null,
  };
}

function onNotePointerMove(event: PointerEvent) {
  const track = swipeTrack;
  if (!track || event.pointerId !== track.pointerId) return;
  if (draggingIndex.value !== null || armedIndex.value !== null) {
    swipeTrack = null;
    swipeDrag.value = null;
    return;
  }
  const deltaX = event.clientX - track.startX;
  const deltaY = event.clientY - track.startY;
  if (Math.abs(deltaX) < 8 && Math.abs(deltaY) < 8) return;
  if (track.axis === null) {
    if (Math.abs(deltaY) >= Math.abs(deltaX)) {
      swipeTrack = null;
      swipeDrag.value = null;
      return;
    }
    track.axis = 'x';
    if (openSwipeId.value && openSwipeId.value !== track.id) openSwipeId.value = null;
  }
  event.preventDefault();
  swipeDrag.value = { id: track.id, offset: noteSwipeOffset(track.baseOffset, deltaX) };
}

function finishNoteSwipe(cancelled = false) {
  const track = swipeTrack;
  if (!track) return;
  const drag = swipeDrag.value?.id === track.id ? swipeDrag.value : null;
  swipeTrack = null;
  swipeDrag.value = null;
  if (!drag) return;
  if (!cancelled) {
    if (shouldOpenNoteSwipe(drag.offset)) openSwipeId.value = track.id;
    else if (openSwipeId.value === track.id) openSwipeId.value = null;
    suppressNoteSwipeClick();
  }
}

function onNotePointerUp(event: PointerEvent) {
  if (swipeTrack && event.pointerId === swipeTrack.pointerId) finishNoteSwipe(false);
}

function onNotePointerCancel(event: PointerEvent) {
  if (swipeTrack && event.pointerId === swipeTrack.pointerId) finishNoteSwipe(true);
}

function onOutsideNotePointerDown(event: PointerEvent) {
  if (!openSwipeId.value && !swipeDrag.value) return;
  const target = event.target as Element | null;
  if (!target?.closest('.note-swipe-shell')) closeNoteSwipe();
}

function handleNoteClick(note: QuickNote) {
  if (swipeSuppressClick) { swipeSuppressClick = false; return; }
  if (openSwipeId.value) { closeNoteSwipe(); return; }
  openDetail(note);
}

watch([armedIndex, draggingIndex], ([armed, dragging]) => {
  if (armed !== null || dragging !== null) closeNoteSwipe();
});
watch(() => visibleNotes.value.map((note) => note.id), (ids) => {
  if (openSwipeId.value && !ids.includes(openSwipeId.value)) closeNoteSwipe();
  if (swipeDrag.value && !ids.includes(swipeDrag.value.id)) closeNoteSwipe();
});

function showCopyNotice(message: string) {
  copyNotice.value = message;
  if (copyNoticeTimer !== null) window.clearTimeout(copyNoticeTimer);
  copyNoticeTimer = window.setTimeout(() => { copyNotice.value = ''; copyNoticeTimer = null; }, 2600);
}

async function copyNote(note: QuickNote) {
  closeNoteSwipe();
  try {
    await copyTextToClipboard(note.content.trim() || note.title);
    navigator.vibrate?.(28);
    showCopyNotice('已复制便签内容');
  } catch (cause) {
    showCopyNotice(cause instanceof Error ? cause.message : '复制失败，请稍后重试。');
  }
}

async function togglePin(note: QuickNote) {
  closeNoteSwipe();
  await getServiceRegistry().quickNotes.setPinned(note.id, note.pinnedAt === null);
  await load();
}

async function archiveCard(note: QuickNote) {
  closeNoteSwipe();
  await getServiceRegistry().quickNotes.archive(note.id, note.archivedAt === null);
  await load();
}

async function deleteCard(note: QuickNote) {
  if (recordBusyId.value) return;
  closeNoteSwipe();
  if (!(await ui.confirm({ title: '删除便签', message: `确定删除便签“${note.title}”吗？删除后可在左上角便签图标的“已删除”中恢复。`, confirmText: '删除', danger: true }))) return;
  recordBusyId.value = note.id;
  recordsError.value = '';
  error.value = '';
  try {
    await getServiceRegistry().quickNotes.remove(note.id);
    await load();
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '删除便签失败。';
    if (recordsOpen.value) recordsError.value = message; else error.value = message;
  } finally { recordBusyId.value = null; }
}

async function restartCompletedNote(note: QuickNote) {
  if (recordBusyId.value) return;
  recordBusyId.value = note.id;
  recordsError.value = '';
  try {
    await getServiceRegistry().quickNotes.archive(note.id, false);
    await load();
  } catch (cause) {
    recordsError.value = cause instanceof Error ? cause.message : '重启便签失败。';
  } finally { recordBusyId.value = null; }
}

async function restoreDeletedNote(note: QuickNote) {
  if (recordBusyId.value) return;
  recordBusyId.value = note.id;
  recordsError.value = '';
  try {
    const restored = await getServiceRegistry().quickNotes.restore(note.id);
    if (!restored) throw new Error('便签不存在或已经恢复。');
    await load();
  } catch (cause) {
    recordsError.value = cause instanceof Error ? cause.message : '恢复便签失败。';
  } finally { recordBusyId.value = null; }
}

async function clearCompletedNotes() {
  if (batchMode.value || completedClearing.value || loading.value || completedNotes.value.length === 0) return;
  recordsError.value = '';
  if (!(await ui.confirm({
    title: '清空已完成便签',
    message: `确定将全部 ${completedNotes.value.length} 条已完成便签移入已删除吗？之后可在已删除中恢复，普通便签不受影响。`,
    confirmText: '清空记录',
    danger: true,
  }))) return;
  completedClearing.value = true;
  try {
    await getServiceRegistry().quickNotes.removeArchived();
    await load();
  } catch (cause) {
    recordsError.value = cause instanceof Error ? cause.message : '清空已完成便签失败。';
  } finally {
    completedClearing.value = false;
  }
}

function enterBatchDeleteMode() {
  if (batchBusy.value || completedClearing.value || visibleDeleted.value.length === 0) return;
  recordsError.value = '';
  selectedDeletedIds.value = [];
  batchMode.value = true;
}

function exitBatchDeleteMode() {
  if (batchBusy.value) return;
  batchMode.value = false;
  selectedDeletedIds.value = [];
}

function toggleDeletedSelection(note: QuickNote) {
  if (!batchMode.value || batchBusy.value) return;
  selectedDeletedIds.value = selectedDeletedIds.value.includes(note.id)
    ? selectedDeletedIds.value.filter((id) => id !== note.id)
    : [...selectedDeletedIds.value, note.id];
}

function toggleSelectAllDeleted() {
  if (!batchMode.value || batchBusy.value) return;
  selectedDeletedIds.value = allDeletedSelected.value ? [] : visibleDeleted.value.map((note) => note.id);
}

async function purgeSelectedDeleted() {
  const ids = [...selectedDeletedIds.value];
  if (!batchMode.value || batchBusy.value || ids.length === 0) return;
  recordsError.value = '';
  if (!(await ui.confirm({
    title: '批量删除便签',
    message: `将永久删除选中的 ${ids.length} 条已删除便签，删除后无法恢复。`,
    confirmText: '永久删除',
    danger: true,
  }))) return;
  batchBusy.value = true;
  try {
    await getServiceRegistry().quickNotes.purgeDeleted(ids);
    batchBusy.value = false;
    exitBatchDeleteMode();
    await load();
  } catch (cause) {
    recordsError.value = cause instanceof Error ? cause.message : '批量删除便签失败。';
  } finally {
    batchBusy.value = false;
  }
}

let disposeBack: (() => void) | null = null;
onMounted(() => {
  window.addEventListener('pointermove', onNotePointerMove, { passive: false });
  window.addEventListener('pointerup', onNotePointerUp);
  window.addEventListener('pointercancel', onNotePointerCancel);
  document.addEventListener('pointerdown', onOutsideNotePointerDown);
  disposeBack = setBackHandler(() => {
    if (showForm.value) { showForm.value = false; return true; }
    if (openSwipeId.value) { closeNoteSwipe(); return true; }
    if (batchMode.value) { exitBatchDeleteMode(); return true; }
    if (recordsOpen.value) { recordsOpen.value = false; return true; }
    return false;
  });
  void load();
});
onBeforeUnmount(() => {
  disposeBack?.();
  window.removeEventListener('pointermove', onNotePointerMove);
  window.removeEventListener('pointerup', onNotePointerUp);
  window.removeEventListener('pointercancel', onNotePointerCancel);
  document.removeEventListener('pointerdown', onOutsideNotePointerDown);
  if (swipeSuppressTimer !== null) window.clearTimeout(swipeSuppressTimer);
  if (copyNoticeTimer !== null) window.clearTimeout(copyNoticeTimer);
});
</script>

<template>
  <section class="page notes-page">
    <TopBar v-model="search" compact placeholder="搜索便签">
      <template #leading>
        <button type="button" class="records-toggle" :class="{ active: recordsOpen }" :aria-expanded="recordsOpen" aria-label="查看便签记录" @click="toggleRecordsView">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.8h8.8L19 7.8v12.4H6z" /><path d="M14.8 3.8v4h4.2M9 11.2h7M9 14.6h5" /></svg>
        </button>
      </template>
    </TopBar>

    <div v-if="loading" class="glass-empty glass-surface">正在加载便签…</div>
    <div v-else-if="visibleNotes.length === 0" class="glass-empty glass-surface">还没有便签，写下第一条主题和内容吧。</div>
    <div v-else class="note-list" ref="listRef" @click.capture="onClickCapture">
      <div
        v-for="(note, index) in visibleNotes"
        :key="note.id"
        class="note-swipe-shell"
        :class="{ revealed: openSwipeId === note.id || swipeDrag?.id === note.id, dragging: draggingIndex === index }"
      >
        <button type="button" class="note-swipe-delete" :tabindex="openSwipeId === note.id ? 0 : -1" :aria-hidden="openSwipeId !== note.id" :aria-label="`删除便签：${note.title}`" @pointerdown.stop @click.stop="deleteCard(note)">删除</button>
        <article
          class="note-row glass-surface"
          :class="{ dragging: draggingIndex === index, 'drag-ready': armedIndex === index, 'drop-target': dropIndex === index && draggingIndex !== null && dropIndex !== draggingIndex, pinned: note.pinnedAt !== null, swiping: swipeDrag?.id === note.id, 'swipe-open': openSwipeId === note.id }"
          :style="noteRowStyle(note, index)"
          role="button"
          tabindex="0"
          @click="handleNoteClick(note)"
          @keydown.enter.self="handleNoteClick(note)"
          @pointerdown="onNotePointerDown($event, note, index)"
          @contextmenu.prevent
        >
          <span class="reorder-handle" data-reorder-handle draggable="false" aria-hidden="true" title="按住四点立即拖动" @dragstart.prevent @contextmenu.prevent>
            <svg viewBox="0 0 24 24"><circle cx="9" cy="9" r="2" /><circle cx="15" cy="9" r="2" /><circle cx="9" cy="15" r="2" /><circle cx="15" cy="15" r="2" /></svg>
          </span>
          <div class="note-main"><div class="note-head"><h2>{{ note.title }}</h2><time class="note-time" :datetime="new Date(note.updatedAt).toISOString()">{{ formatCreatedAt(note.updatedAt) }}</time></div><p><span v-if="categoryFor(note)" class="note-category">{{ categoryFor(note)?.icon }} {{ categoryFor(note)?.name }}</span><span class="note-preview">{{ note.content || '没有正文内容' }}</span></p></div>
          <div class="note-actions">
            <button type="button" class="note-text-action pin" :class="{ active: note.pinnedAt !== null }" :aria-label="note.pinnedAt !== null ? '取消置顶便签' : '置顶便签'" @pointerdown.stop @click.stop="togglePin(note)">{{ note.pinnedAt !== null ? '已置顶' : '置顶' }}</button>
            <button type="button" class="note-text-action complete" aria-label="完成便签" @pointerdown.stop @click.stop="archiveCard(note)">完成</button>
            <button type="button" class="note-action copy" aria-label="复制便签内容" title="复制便签内容" @pointerdown.stop @click.stop="copyNote(note)"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2" /></svg></button>
          </div>
        </article>
      </div>
    </div>

    <button type="button" class="notes-fab" aria-label="新增便签" @click="showForm = true">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13" /></svg>
    </button>

    <div v-if="recordsOpen" class="records-dismiss" @pointerdown.stop="closeRecords"></div>
    <Transition name="records-pop">
      <aside v-if="recordsOpen" class="records-drawer" aria-label="便签记录">
        <div class="records-head">
          <div><strong>便签记录</strong><span>{{ recordCount }}</span></div>
          <button type="button" aria-label="关闭便签记录" @click="closeRecords">×</button>
        </div>
        <div class="record-categories" role="tablist" aria-label="按分类筛选便签记录">
          <button type="button" class="record-category-pill" :class="{ active: recordCategoryFilter === 'all' }" :disabled="batchBusy" @click="recordCategoryFilter = 'all'">全部</button>
          <button v-for="category in categories" :key="category.id" type="button" class="record-category-pill" :class="{ active: recordCategoryFilter === category.id }" :disabled="batchBusy" @click="recordCategoryFilter = category.id"><span>{{ category.icon }}</span>{{ category.name }}</button>
          <button type="button" class="record-category-pill" :class="{ active: recordCategoryFilter === 'uncategorized' }" :disabled="batchBusy" @click="recordCategoryFilter = 'uncategorized'">未分类</button>
        </div>
        <div v-if="recordsError" class="records-error">{{ recordsError }}</div>
        <div class="records-list">
          <div v-if="loading" class="records-empty">正在加载…</div>
          <div v-else-if="recordCount === 0" class="records-empty">{{ completedNotes.length + deletedNotes.length === 0 ? '还没有已完成或已删除的便签' : '当前筛选下没有匹配的便签记录' }}</div>
          <template v-else>
            <section v-if="!batchMode && visibleCompleted.length" class="record-group">
              <header class="record-group-head completed">
                <span class="group-dot" aria-hidden="true"></span><strong>已完成</strong><small>{{ visibleCompleted.length }}</small>
                <button type="button" class="record-head-action clear" :disabled="loading || completedClearing || recordBusyId !== null || completedNotes.length === 0" @click="clearCompletedNotes">{{ completedClearing ? '清空中…' : '清空已完成' }}</button>
              </header>
              <div v-for="note in visibleCompleted" :key="note.id" class="history-note" role="button" tabindex="0" @click="openDetail(note)" @keydown.enter.self="openDetail(note)">
                <span class="history-note-icon completed" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3.8h8.8L19 7.8v12.4H6z" /><path d="M14.8 3.8v4h4.2M9 11.2h7M9 14.6h5" /></svg></span>
                <span class="history-copy"><strong>{{ note.title }}</strong><small>{{ recordDetail(note, 'completed') }}</small></span>
                <span class="history-note-actions">
                  <button type="button" class="record-action restart" :disabled="recordBusyId !== null" @click.stop="restartCompletedNote(note)">{{ recordBusyId === note.id ? '处理中' : '重启' }}</button>
                  <HistoryDeleteButton :label="`删除便签：${note.title}`" :disabled="recordBusyId !== null" @delete="deleteCard(note)" />
                </span>
              </div>
            </section>
            <section v-if="visibleDeleted.length" class="record-group">
              <header class="record-group-head deleted">
                <span class="group-dot" aria-hidden="true"></span><strong>已删除</strong><small>{{ visibleDeleted.length }}</small>
                <button v-if="!batchMode" type="button" class="record-head-action" :disabled="loading || completedClearing || recordBusyId !== null || batchBusy" @click="enterBatchDeleteMode">批量操作</button>
                <span v-else class="record-head-actions">
                  <button type="button" class="record-head-action" :disabled="batchBusy" @click="toggleSelectAllDeleted">{{ allDeletedSelected ? '取消全选' : '全选' }}</button>
                  <button type="button" class="record-head-action danger" :disabled="batchBusy || selectedDeletedIds.length === 0" @click="purgeSelectedDeleted">{{ batchBusy ? '处理中…' : `删除（${selectedDeletedIds.length}）` }}</button>
                  <button type="button" class="record-head-action" :disabled="batchBusy" @click="exitBatchDeleteMode">完成</button>
                </span>
              </header>
              <div
                v-for="note in visibleDeleted"
                :key="note.id"
                class="history-note deleted"
                :class="{ selectable: batchMode, selected: batchMode && selectedDeletedIds.includes(note.id) }"
                :role="batchMode ? 'checkbox' : undefined"
                :aria-checked="batchMode ? selectedDeletedIds.includes(note.id) : undefined"
                :tabindex="batchMode ? 0 : undefined"
                @click="batchMode && toggleDeletedSelection(note)"
                @keydown.space.self.prevent="toggleDeletedSelection(note)"
                @keydown.enter.self.prevent="toggleDeletedSelection(note)"
              >
                <span v-if="batchMode" class="history-select-check" :class="{ active: selectedDeletedIds.includes(note.id) }" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.2 4.2L19 7" /></svg></span>
                <span v-else class="history-note-icon deleted" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10.5v6M14 10.5v6" /></svg></span>
                <span class="history-copy"><strong>{{ note.title }}</strong><small>{{ recordDetail(note, 'deleted') }}</small></span>
                <button v-if="!batchMode" type="button" class="record-action restore" :disabled="recordBusyId !== null" @click.stop="restoreDeletedNote(note)">{{ recordBusyId === note.id ? '处理中' : '恢复' }}</button>
              </div>
            </section>
          </template>
        </div>
      </aside>
    </Transition>

    <div v-if="showForm" class="modal-mask" @click.self="showForm = false">
      <form class="glass-modal note-modal" @submit.prevent="addNote">
        <header class="note-modal-head">
          <span class="note-modal-icon" aria-hidden="true">📝</span>
          <div><h2>新建便签</h2><p>记下没有明确时间的想法或清单</p></div>
          <button type="button" class="note-modal-close" aria-label="关闭新建便签" @click="showForm = false">×</button>
        </header>
        <div v-if="error" class="form-error">{{ error }}</div>
        <div class="note-modal-fields">
          <label><span>主题 <em>*</em></span><input v-model="title" type="text" maxlength="60" placeholder="例如：周末采购清单" autofocus /></label>
          <label><span>内容</span><textarea v-model="content" rows="5" placeholder="写下你想记住的内容…"></textarea></label>
          <div class="note-field"><span>分类</span><GlassOptionPicker v-model="formCategoryId" :options="categoryPickerOptions" title="选择便签分类" placeholder="未分类" /></div>
        </div>
        <div class="note-form-actions">
          <button type="button" class="note-form-button secondary" @click="showForm = false">取消</button>
          <button type="submit" class="note-form-button primary">保存</button>
        </div>
      </form>
    </div>

    <Transition name="copy-toast">
      <div v-if="copyNotice" class="copy-toast glass-surface" role="status">{{ copyNotice }}</div>
    </Transition>
  </section>
</template>

<style scoped>
.notes-page { padding-top: calc(var(--safe-top) + 14px); padding-bottom: calc(var(--nav-clearance) + 24px); }
.records-toggle { display: grid; place-items: center; flex: none; width: 38px; height: 38px; padding: 0; border: 1px solid var(--glass-border); border-radius: 14px; background: var(--glass-bg); box-shadow: var(--glass-shadow); color: var(--color-muted); cursor: pointer; backdrop-filter: blur(var(--glass-blur)) saturate(140%); -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(140%); transition: transform .16s ease, color .16s ease, background .16s ease; }
.records-toggle:active { transform: scale(.94); }
.records-toggle svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.records-toggle.active { border-color: rgba(79, 110, 247, .28); background: rgba(79, 110, 247, .13) !important; color: var(--accent); }
.glass-empty { padding: 26px 16px; border-radius: 20px; color: var(--color-muted); text-align: center; font-size: 13px; }
.note-list { display: flex; flex-direction: column; gap: 8px; }
.note-swipe-shell { position: relative; overflow-x: clip; overflow-y: visible; border-radius: 18px; isolation: isolate; }
.note-swipe-shell.dragging { z-index: 38; overflow-x: visible; }
.note-swipe-delete { position: absolute; top: 0; right: 0; bottom: 0; z-index: 0; display: flex; align-items: center; justify-content: center; width: 82px; padding: 0; border: 0; border-radius: 0 18px 18px 0; background: transparent; color: transparent; font: inherit; font-size: 13px; font-weight: 700; pointer-events: none; transition: background .15s ease, color .15s ease, filter .15s ease; }
.note-swipe-shell.revealed .note-swipe-delete { background: #e04545; color: #fff; pointer-events: auto; box-shadow: inset 1px 0 0 rgba(255, 255, 255, .15); }
.note-swipe-delete:active { filter: brightness(.93); }
.note-row { position: relative; z-index: 1; display: flex; align-items: flex-start; gap: 7px; width: 100%; padding: 10px 11px 10px 9px !important; border-radius: 18px !important; cursor: pointer; transition: transform .22s cubic-bezier(.2, .8, .2, 1), opacity .16s ease, border-color .22s ease, box-shadow .22s ease; touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.note-row > .reorder-handle { margin-top: 1px; }
.note-row.swiping { transition: none; will-change: transform; }
.note-row.drag-ready { border-color: rgba(79, 140, 255, .46) !important; box-shadow: 0 14px 34px rgba(79, 140, 255, .22); transform: translateY(-2px) scale(1.012); }
.note-row.drag-ready, .note-row.dragging { touch-action: none; }
.note-row.dragging { z-index: 38; opacity: .94; box-shadow: 0 16px 36px rgba(79,140,255,.28); transition: none; will-change: transform; }
.note-row.drop-target:not(.dragging) { border-color: rgba(79, 110, 247, .48) !important; box-shadow: 0 0 0 2px rgba(79, 110, 247, .12), var(--glass-shadow); }
.note-row.pinned { border-color: rgba(79,140,255,.32) !important; }
.note-main { flex: 1; min-width: 0; padding-top: 1px; }
.note-head { display: flex; align-items: baseline; gap: 7px; min-width: 0; margin-bottom: 2px; }
.note-main h2 { flex: 1; min-width: 0; margin: 0; overflow: hidden; color: var(--color-ink); font-size: 15px; font-weight: 700; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.note-category { flex: none; max-width: 78px; overflow: hidden; padding: 1px 5px; border-radius: 999px; background: rgba(79, 110, 247, .1); color: var(--accent); font-size: 8.5px; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.note-time { flex: none; color: var(--color-muted); font-size: 9.5px; line-height: 1.2; opacity: .82; white-space: nowrap; }
.note-main p { display: flex; align-items: center; gap: 4px; min-width: 0; margin: 0; color: var(--color-muted); font-size: 12.5px; line-height: 1.4; }
.note-preview { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.note-actions { display: flex; align-items: center; gap: 3px; flex: 0 0 auto; }
.note-action { display: grid; place-items: center; width: 27px; height: 27px; border: 0; border-radius: 9px; background: var(--control-bg); cursor: pointer; transition: transform .15s ease, background .15s ease; }
.note-action:active { transform: scale(.92); }
.note-action svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.note-text-action { flex: none; height: 27px; padding: 0 8px; border: 1px solid var(--glass-border); border-radius: 999px; background: var(--control-bg); color: var(--color-muted); font-size: 11px; font-weight: 550; line-height: 1; cursor: pointer; transition: transform .15s ease, background .15s ease; }
.note-text-action:active { transform: scale(.94); }
.note-text-action.pin.active { background: rgba(79, 140, 255, .14); color: var(--accent); font-weight: 650; }
.note-text-action.complete { border-color: rgba(16, 155, 128, .25); background: rgba(16, 155, 128, .14); color: #0f9b82; font-weight: 650; }
.note-action.copy { color: var(--accent); background: rgba(79, 110, 247, .11); }
[data-theme="dark"] .note-text-action.complete { color: #6fd8c4; }
.notes-fab { position: fixed; right: max(18px, calc((100vw - 760px) / 2 + 18px)); bottom: var(--fab-bottom); z-index: 20; display: grid; place-items: center; width: var(--fab-size); height: var(--fab-size); padding: 0; border: 1px solid var(--glass-border); border-radius: 50%; background: var(--glass-bg-strong); box-shadow: var(--glass-shadow-float), 0 10px 24px rgba(79, 110, 247, .16); color: var(--accent); cursor: pointer; backdrop-filter: blur(var(--glass-blur)) saturate(150%); -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(150%); transition: transform .16s ease; }
.notes-fab:active { transform: scale(.92); }
.notes-fab svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
.copy-toast { position: fixed; right: 16px; bottom: calc(var(--fab-bottom) + var(--fab-size) + 12px); left: 16px; z-index: 58; width: fit-content; max-width: calc(100vw - 32px); margin: 0 auto; padding: 9px 14px; border-radius: 999px; color: var(--color-ink); font-size: 12px; font-weight: 600; text-align: center; pointer-events: none; }
.copy-toast-enter-active, .copy-toast-leave-active { transition: opacity .16s ease, transform .16s ease; }
.copy-toast-enter-from, .copy-toast-leave-to { opacity: 0; transform: translateY(6px) scale(.96); }
.records-dismiss { position: fixed; inset: 0; z-index: 54; background: transparent; }
.records-drawer { position: fixed; top: calc(var(--safe-top) + 14px); bottom: var(--nav-clearance); left: max(16px, calc((100vw - 760px) / 2 + 16px)); z-index: 55; display: flex; flex-direction: column; width: min(76vw, 320px); overflow: hidden; border: 1px solid var(--glass-border); border-radius: 0 20px 20px 0; background: linear-gradient(145deg, rgba(238, 244, 255, .97), rgba(246, 242, 255, .97) 52%, rgba(234, 248, 247, .97)); box-shadow: 12px 0 34px rgba(38, 52, 96, .18); backdrop-filter: blur(26px) saturate(140%); -webkit-backdrop-filter: blur(26px) saturate(140%); }
[data-theme="dark"] .records-drawer { background: linear-gradient(145deg, rgba(15, 23, 42, .97), rgba(21, 28, 50, .97) 52%, rgba(17, 33, 36, .97)); box-shadow: 12px 0 34px rgba(0, 0, 0, .38); }
.records-head { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 8px; min-height: 46px; padding: 7px 8px 6px 12px; border-bottom: 1px solid var(--separator); }
.records-head > div { display: flex; align-items: baseline; gap: 6px; }
.records-head strong { color: var(--color-ink); font-size: 13px; font-weight: 650; }
.records-head span { color: var(--color-muted); font-size: 12px; }
.records-head button { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 9px; background: transparent; color: var(--color-muted); font-size: 20px; cursor: pointer; }
.record-categories { display: flex; flex: none; gap: 5px; padding: 6px 8px; overflow-x: auto; border-bottom: 1px solid var(--separator); overscroll-behavior-x: contain; scrollbar-width: none; white-space: nowrap; }
.record-categories::-webkit-scrollbar { display: none; }
.record-category-pill { display: inline-flex; align-items: center; gap: 3px; flex: 0 0 auto; height: 25px; padding: 0 9px; border: 1px solid var(--glass-border); border-radius: 999px; background: var(--control-bg); color: var(--color-muted); font: inherit; font-size: 10.5px; font-weight: 600; white-space: nowrap; cursor: pointer; transition: transform .15s ease, color .15s ease, background .15s ease; }
.record-category-pill:active { transform: scale(.95); }
.record-category-pill:disabled { opacity: .45; cursor: wait; }
.record-category-pill.active { border-color: rgba(79, 110, 247, .28); background: rgba(79, 110, 247, .15); color: var(--accent); }
.records-error { flex: none; margin: 7px 7px 0; padding: 7px 9px; border-radius: 10px; background: var(--danger-surface); color: var(--danger); font-size: 11px; line-height: 1.45; }
.records-list { display: flex; flex: 1; flex-direction: column; gap: 3px; min-height: 0; padding: 6px; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.records-empty { padding: 34px 10px; color: var(--color-muted); font-size: 12px; text-align: center; }
.record-group { display: flex; flex-direction: column; gap: 2px; margin-bottom: 4px; }
.record-group-head { display: flex; align-items: center; gap: 5px; min-height: 29px; padding: 4px 7px 3px; color: var(--color-muted); }
.record-group-head > .group-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; }
.record-group-head.completed > .group-dot { background: #10a38a; }
.record-group-head.deleted > .group-dot { background: var(--danger); }
.record-group-head strong { font-size: 11px; font-weight: 700; }
.record-group-head small { font-size: 9.5px; font-weight: 650; }
.record-group-head > .record-head-action { margin-left: auto; }
.record-head-actions { display: inline-flex; align-items: center; flex: none; gap: 3px; margin-left: auto; }
.record-head-action { display: inline-flex; align-items: center; justify-content: center; flex: none; height: 23px; padding: 0 7px; border: 1px solid rgba(79, 110, 247, .22); border-radius: 999px; background: rgba(79, 110, 247, .1); color: var(--accent); font: inherit; font-size: 9.5px; font-weight: 650; line-height: 1; white-space: nowrap; cursor: pointer; transition: transform .15s ease, opacity .15s ease; }
.record-head-action:active:not(:disabled) { transform: scale(.94); }
.record-head-action:disabled { opacity: .4; cursor: wait; }
.record-head-action.clear, .record-head-action.danger { border-color: rgba(217, 83, 79, .24); background: var(--danger-surface); color: var(--danger); }
.history-note { display: flex; flex: none; align-items: center; gap: 7px; min-height: 43px; padding: 6px 7px; border-radius: 11px; }
.history-note[role="button"] { cursor: pointer; transition: background .15s ease; }
.history-note[role="button"]:active { background: rgba(79, 140, 255, .08); }
.history-note.selectable { cursor: pointer; border: 1px solid transparent; transition: background .15s ease, border-color .15s ease, box-shadow .15s ease; }
.history-note.selectable:active { background: rgba(79, 140, 255, .08); }
.history-note.selected { border-color: rgba(79, 110, 247, .42); background: rgba(79, 110, 247, .11); box-shadow: 0 3px 10px rgba(79, 110, 247, .1); }
.history-note:focus-visible { outline: 2px solid rgba(79, 110, 247, .55); outline-offset: -1px; }
.history-select-check { display: grid; place-items: center; flex: none; width: 25px; height: 25px; border: 1px solid var(--glass-border); border-radius: 8px; background: var(--control-bg); color: transparent; transition: background .15s ease, border-color .15s ease, color .15s ease; }
.history-select-check.active { border-color: var(--accent); background: var(--accent); color: #fff; }
.history-select-check svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.history-note-icon { display: grid; place-items: center; flex: none; width: 25px; height: 25px; border-radius: 8px; }
.history-note-icon.completed { background: rgba(16, 155, 128, .13); color: #0f9b82; }
.history-note-icon.deleted { background: var(--danger-surface); color: var(--danger); }
.history-note-icon svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.history-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 1px; }
.history-copy strong { overflow: hidden; color: var(--color-ink); font-size: 12px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.history-copy small { overflow: hidden; color: var(--color-muted); font-size: 9.5px; text-overflow: ellipsis; white-space: nowrap; }
.history-note-actions { display: inline-flex; flex: none; align-items: center; gap: 3px; }
.record-action { display: inline-flex; align-items: center; justify-content: center; flex: none; height: 27px; padding: 0 8px; border: 1px solid transparent; border-radius: 999px; font: inherit; font-size: 10.5px; font-weight: 650; line-height: 1; white-space: nowrap; cursor: pointer; transition: transform .15s ease, opacity .15s ease; }
.record-action:active:not(:disabled) { transform: scale(.93); }
.record-action:disabled { opacity: .45; cursor: wait; }
.record-action.restart { border-color: rgba(16, 155, 128, .25); background: rgba(16, 155, 128, .14); color: #0f9b82; }
.record-action.restore { border-color: rgba(79, 110, 247, .24); background: rgba(79, 110, 247, .13); color: var(--accent); }
.records-pop-enter-active, .records-pop-leave-active { transition: transform .2s cubic-bezier(.2, .8, .2, 1), opacity .16s ease; }
.records-pop-enter-from, .records-pop-leave-to { opacity: 0; transform: translateX(-16px) scale(.985); }
[data-theme="dark"] .history-note-icon.completed, [data-theme="dark"] .record-action.restart { color: #6fd8c4; }
.modal-mask { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 18px; background: rgba(30, 41, 59, .32); backdrop-filter: blur(8px); }
.note-modal { width: min(100%, 430px); max-height: 88vh; overflow-y: auto; padding: 17px; border: 1px solid var(--glass-border); }
.note-modal-head { display: flex; align-items: center; gap: 10px; margin-bottom: 13px; }
.note-modal-icon { display: grid; place-items: center; flex: none; width: 38px; height: 38px; border-radius: 13px; background: rgba(79, 140, 255, .12); font-size: 19px; }
.note-modal-head > div { flex: 1; min-width: 0; }
.note-modal-head h2 { margin: 0 !important; color: var(--color-ink); font-size: 19px; line-height: 1.3; }
.note-modal-head p { margin: 2px 0 0; color: var(--color-muted); font-size: 10.5px; }
.note-modal-close { display: grid; place-items: center; flex: none; width: 31px; height: 31px; border: 0; border-radius: 10px; background: var(--control-bg); color: var(--color-muted); font-size: 21px; line-height: 1; cursor: pointer; }
.note-modal-fields { display: flex; flex-direction: column; gap: 11px; padding: 12px; border: 1px solid var(--glass-border); border-radius: 18px; background: var(--surface-tint); }
.note-modal label, .note-field { display: flex; flex-direction: column; gap: 5px; color: var(--color-ink); font-size: 12px; font-weight: 650; }
.note-modal label em { color: var(--danger-ink); font-style: normal; }
.note-modal input, .note-modal textarea { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; outline: 0; background: var(--field-bg); padding: 10px 11px; color: var(--color-ink); font: inherit; font-size: 13px; font-weight: 400; line-height: 1.55; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .16); }
.note-modal input:focus, .note-modal textarea:focus { border-color: rgba(79, 140, 255, .56); box-shadow: 0 0 0 3px rgba(79, 140, 255, .11); }
.note-modal input { font-size: 14px; font-weight: 600; }
.note-modal textarea { min-height: 112px; resize: vertical; }
.form-error { margin-bottom: 10px; padding: 8px 10px; border-radius: 11px; background: var(--danger-surface); color: var(--danger-ink); font-size: 12px; }
.note-form-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 14px; padding-top: 2px; }
.note-form-button { min-width: 88px; padding: 11px 18px; border: 1px solid transparent; border-radius: 15px; font: inherit; font-size: 13px; font-weight: 650; line-height: 1.2; cursor: pointer; box-shadow: var(--glass-shadow); transition: transform .15s ease, opacity .15s ease, background .15s ease; }
.note-form-button:active { transform: scale(.965); }
.note-form-button.primary { background: var(--color-brand); color: #fff; box-shadow: 0 8px 20px rgba(79, 110, 247, .26); }
.note-form-button.secondary { border-color: var(--color-line); background: var(--glass-bg-strong); color: var(--color-ink); }
</style>
