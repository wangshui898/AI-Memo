<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import HistoryClearButton from '@/components/HistoryClearButton.vue';
import TopBar from '@/components/TopBar.vue';
import { useLongPressReorder } from '@/composables/useLongPressReorder';
import { getServiceRegistry } from '@/services/runtime';
import { setBackHandler } from '@/utils/backHandler';
import { useUiStore } from '@/stores/ui';
import { formatCreatedAt } from '@/utils/format';
import { copyTextToClipboard } from '@/utils/clipboard';
import type { QuickNote } from '@/services';

const ui = useUiStore();
const router = useRouter();
const notes = ref<QuickNote[]>([]);
const completedNotes = ref<QuickNote[]>([]);
const search = ref('');
const loading = ref(true);
const completedOpen = ref(false);
const showForm = ref(false);
const title = ref('');
const content = ref('');
const error = ref('');
const completedClearing = ref(false);
const completedError = ref('');
const copyNotice = ref('');
const copyCandidate = ref<QuickNote | null>(null);
let copyNoticeTimer: number | null = null;
const listRef = ref<HTMLElement | null>(null);

const visibleNotes = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return notes.value;
  return notes.value.filter((note) => `${note.title} ${note.content}`.toLowerCase().includes(keyword));
});
const visibleCompleted = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  if (!keyword) return completedNotes.value;
  return completedNotes.value.filter((note) => `${note.title} ${note.content}`.toLowerCase().includes(keyword));
});

async function load() {
  loading.value = true;
  try {
    [notes.value, completedNotes.value] = await Promise.all([
      getServiceRegistry().quickNotes.list(false),
      getServiceRegistry().quickNotes.list(true),
    ]);
  }
  finally { loading.value = false; }
}

async function toggleCompletedView() {
  completedOpen.value = !completedOpen.value;
  completedError.value = '';
  if (completedOpen.value) await load();
}

async function addNote() {
  error.value = '';
  try {
    await getServiceRegistry().quickNotes.create(title.value, content.value);
    title.value = ''; content.value = ''; showForm.value = false;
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
  { delay: 600, copyDelay: 2000, onLongPressCopy: (index) => showCopyAction(index) },
);

function showCopyAction(index: number) {
  const note = visibleNotes.value[index];
  if (!note) return;
  copyCandidate.value = note;
  navigator.vibrate?.(20);
}

async function confirmCopyAction() {
  const note = copyCandidate.value;
  copyCandidate.value = null;
  if (note) await copyNote(note);
}

function showCopyNotice(message: string) {
  copyNotice.value = message;
  if (copyNoticeTimer !== null) window.clearTimeout(copyNoticeTimer);
  copyNoticeTimer = window.setTimeout(() => { copyNotice.value = ''; copyNoticeTimer = null; }, 2600);
}

async function copyNote(note: QuickNote) {
  try {
    await copyTextToClipboard(note.content.trim() || note.title);
    navigator.vibrate?.(28);
    showCopyNotice('已复制便签内容');
  } catch (cause) {
    showCopyNotice(cause instanceof Error ? cause.message : '复制失败，请稍后重试。');
  }
}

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

async function clearCompletedNotes() {
  if (completedClearing.value || loading.value || completedNotes.value.length === 0) return;
  completedError.value = '';
  if (!(await ui.confirm({
    title: '清空已完成便签',
    message: `确定清空全部 ${completedNotes.value.length} 条已完成便签吗？清空后无法恢复，普通便签不受影响。`,
    confirmText: '清空记录',
    danger: true,
  }))) return;
  completedClearing.value = true;
  try {
    await getServiceRegistry().quickNotes.removeArchived();
    await load();
  } catch (cause) {
    completedError.value = cause instanceof Error ? cause.message : '清空已完成便签失败。';
  } finally {
    completedClearing.value = false;
  }
}

let disposeBack: (() => void) | null = null;
onMounted(() => {
  disposeBack = setBackHandler(() => {
    if (copyCandidate.value) { copyCandidate.value = null; return true; }
    if (showForm.value) { showForm.value = false; return true; }
    if (completedOpen.value) { completedOpen.value = false; return true; }
    return false;
  });
  void load();
});
onBeforeUnmount(() => {
  disposeBack?.();
  if (copyNoticeTimer !== null) window.clearTimeout(copyNoticeTimer);
});
</script>

<template>
  <section class="page notes-page">
    <TopBar v-model="search" compact placeholder="搜索便签">
      <template #leading>
        <button type="button" class="completed-toggle" :class="{ active: completedOpen }" :aria-expanded="completedOpen" aria-label="查看已完成便签" @click="toggleCompletedView">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2" /><path d="m8.2 12.2 2.5 2.5 5.1-5.4" /></svg>
        </button>
      </template>
    </TopBar>

    <div v-if="loading" class="glass-empty glass-surface">正在加载便签…</div>
    <div v-else-if="visibleNotes.length === 0" class="glass-empty glass-surface">还没有便签，写下第一条主题和内容吧。</div>
    <div v-else class="note-list" ref="listRef" @click.capture="onClickCapture">
      <article
        v-for="(note, index) in visibleNotes"
        :key="note.id"
        class="note-row glass-surface"
        :class="{ dragging: draggingIndex === index, 'drag-ready': armedIndex === index, 'drop-target': dropIndex === index && draggingIndex !== null && dropIndex !== draggingIndex, pinned: note.pinnedAt !== null }"
        :style="draggingIndex === index ? { transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)` } : itemOffsets[index] !== undefined ? { transform: `translate3d(0, ${itemOffsets[index]}px, 0)` } : undefined"
        role="button"
        tabindex="0"
        @click="openDetail(note)"
        @keydown.enter="openDetail(note)"
        @pointerdown="onPointerDown($event, index)"
        @contextmenu.prevent
      >
        <span class="reorder-handle" data-reorder-handle draggable="false" aria-hidden="true" title="按住四点立即拖动" @dragstart.prevent @contextmenu.prevent>
          <svg viewBox="0 0 24 24"><circle cx="9" cy="9" r="2" /><circle cx="15" cy="9" r="2" /><circle cx="9" cy="15" r="2" /><circle cx="15" cy="15" r="2" /></svg>
        </span>
        <div class="note-main"><div class="note-head"><h2>{{ note.title }}</h2><time class="note-time" :datetime="new Date(note.updatedAt).toISOString()">{{ formatCreatedAt(note.updatedAt) }}</time></div><p>{{ note.content || '没有正文内容' }}</p></div>
        <div class="note-actions">
          <button type="button" class="note-text-action pin" :class="{ active: note.pinnedAt !== null }" :aria-label="note.pinnedAt !== null ? '取消置顶便签' : '置顶便签'" @pointerdown.stop @click.stop="togglePin(note)">{{ note.pinnedAt !== null ? '已置顶' : '置顶' }}</button>
          <button type="button" class="note-text-action complete" aria-label="完成便签" @pointerdown.stop @click.stop="archiveCard(note)">完成</button>
          <button type="button" class="note-action delete" aria-label="删除便签" @pointerdown.stop @click.stop="deleteCard(note)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10.5v6M14 10.5v6" /></svg></button>
        </div>
      </article>
    </div>

    <button type="button" class="notes-fab" aria-label="新增便签" @click="showForm = true">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13" /></svg>
    </button>

    <Transition name="copy-action">
      <div v-if="copyCandidate" class="copy-action-layer" @pointerdown.self="copyCandidate = null">
        <button type="button" class="copy-action-button" @pointerdown.stop @click.stop="confirmCopyAction">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2" /></svg>
          <span>复制便签内容</span>
        </button>
      </div>
    </Transition>

    <div v-if="completedOpen" class="completed-dismiss" @pointerdown.stop="completedOpen = false"></div>
    <Transition name="completed-pop">
      <aside v-if="completedOpen" class="completed-drawer" aria-label="已完成便签">
        <div class="completed-head">
          <div><strong>已完成</strong><span>{{ completedNotes.length }}</span></div>
          <button type="button" aria-label="关闭已完成便签" @click="completedOpen = false">×</button>
        </div>
        <div v-if="completedError" class="completed-error">{{ completedError }}</div>
        <div class="completed-list">
          <div v-if="loading" class="completed-empty">正在加载…</div>
          <div v-else-if="visibleCompleted.length === 0" class="completed-empty">还没有已完成的便签</div>
          <template v-else>
            <article v-for="note in visibleCompleted" :key="note.id" class="completed-row glass-surface" role="button" tabindex="0" @click="openDetail(note)" @keydown.enter="openDetail(note)">
              <div class="note-main"><div class="note-head"><h2>{{ note.title }}</h2><time class="note-time" :datetime="new Date(note.updatedAt).toISOString()">{{ formatCreatedAt(note.updatedAt) }}</time></div><p>{{ note.content || '没有正文内容' }}</p></div>
              <div class="note-actions">
                <button type="button" class="note-text-action restart" aria-label="重启便签并返回普通列表" @pointerdown.stop @click.stop="archiveCard(note)">重启</button>
                <button type="button" class="note-action delete" aria-label="删除便签" @pointerdown.stop @click.stop="deleteCard(note)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10.5v6M14 10.5v6" /></svg></button>
              </div>
            </article>
          </template>
        </div>
        <HistoryClearButton
          :busy="completedClearing"
          :disabled="loading || completedClearing || completedNotes.length === 0"
          @clear="clearCompletedNotes"
        />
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
        </div>
        <div class="modal-actions"><button type="button" class="modal-button" @click="showForm = false">取消</button><button type="submit" class="modal-button primary">保存便签</button></div>
      </form>
    </div>

    <Transition name="copy-toast">
      <div v-if="copyNotice" class="copy-toast glass-surface" role="status">{{ copyNotice }}</div>
    </Transition>
  </section>
</template>

<style scoped>
.notes-page { padding-top: calc(var(--safe-top) + 14px); padding-bottom: calc(var(--nav-clearance) + 24px); }
.completed-toggle { display: grid; place-items: center; flex: none; width: 38px; height: 38px; padding: 0; border: 1px solid var(--glass-border); border-radius: 14px; background: var(--glass-bg); box-shadow: var(--glass-shadow); color: var(--color-muted); cursor: pointer; backdrop-filter: blur(var(--glass-blur)) saturate(140%); -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(140%); }
.completed-toggle svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.completed-toggle.active { border-color: rgba(16, 155, 128, .28); background: rgba(16, 155, 128, .13) !important; color: #0f9b82; }
.glass-empty { padding: 26px 16px; border-radius: 20px; color: var(--color-muted); text-align: center; font-size: 13px; }
.note-list { display: flex; flex-direction: column; gap: 8px; }
.note-row { display: flex; align-items: flex-start; gap: 7px; padding: 10px 11px 10px 9px !important; border-radius: 18px !important; cursor: pointer; transition: transform .22s cubic-bezier(.2, .8, .2, 1), opacity .16s ease, border-color .22s ease, box-shadow .22s ease; touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.note-row > .reorder-handle { margin-top: 1px; }
.note-row.drag-ready { border-color: rgba(79, 140, 255, .46) !important; box-shadow: 0 14px 34px rgba(79, 140, 255, .22); transform: translateY(-2px) scale(1.012); }
.note-row.drag-ready, .note-row.dragging { touch-action: none; }
.note-row.dragging { z-index: 38; opacity: .94; box-shadow: 0 16px 36px rgba(79,140,255,.28); transition: none; will-change: transform; }
.note-row.drop-target:not(.dragging) { border-color: rgba(79, 110, 247, .48) !important; box-shadow: 0 0 0 2px rgba(79, 110, 247, .12), var(--glass-shadow); }
.note-row.pinned { border-color: rgba(79,140,255,.32) !important; }
.note-main { flex: 1; min-width: 0; padding-top: 1px; }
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
.note-text-action.complete { border-color: rgba(16, 155, 128, .25); background: rgba(16, 155, 128, .14); color: #0f9b82; font-weight: 650; }
.note-text-action.restart { border-color: rgba(16, 155, 128, .25); background: rgba(16, 155, 128, .14); color: #0f9b82; font-weight: 650; }
.note-action.delete { color: var(--danger); background: var(--danger-surface); }
[data-theme="dark"] .note-text-action.complete, [data-theme="dark"] .note-text-action.restart { color: #6fd8c4; }
.notes-fab { position: fixed; right: max(18px, calc((100vw - 760px) / 2 + 18px)); bottom: var(--fab-bottom); z-index: 20; display: grid; place-items: center; width: var(--fab-size); height: var(--fab-size); padding: 0; border: 1px solid var(--glass-border); border-radius: 50%; background: var(--glass-bg-strong); box-shadow: var(--glass-shadow-float), 0 10px 24px rgba(79, 110, 247, .16); color: var(--accent); cursor: pointer; backdrop-filter: blur(var(--glass-blur)) saturate(150%); -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(150%); transition: transform .16s ease; }
.notes-fab:active { transform: scale(.92); }
.notes-fab svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
.copy-action-layer { position: fixed; inset: 0; z-index: 59; display: flex; align-items: flex-end; justify-content: center; padding: 0 18px calc(var(--fab-bottom) + var(--fab-size) + 16px); background: transparent; }
.copy-action-button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 18px; border: 1px solid rgba(255, 255, 255, .32); border-radius: 999px; background: linear-gradient(135deg, #4f8cff 0%, #756cf5 58%, #5d8df7 100%); color: #fff; font-size: 13px; font-weight: 650; box-shadow: 0 12px 30px rgba(66, 87, 190, .32), inset 0 1px 0 rgba(255, 255, 255, .26); cursor: pointer; }
.copy-action-button svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.copy-action-enter-active, .copy-action-leave-active { transition: opacity .16s ease, transform .18s cubic-bezier(.2, .8, .2, 1); }
.copy-action-enter-from, .copy-action-leave-to { opacity: 0; transform: translateY(8px) scale(.94); }
.copy-toast { position: fixed; right: 16px; bottom: calc(var(--fab-bottom) + var(--fab-size) + 12px); left: 16px; z-index: 58; width: fit-content; max-width: calc(100vw - 32px); margin: 0 auto; padding: 9px 14px; border-radius: 999px; color: var(--color-ink); font-size: 12px; font-weight: 600; text-align: center; pointer-events: none; }
.copy-toast-enter-active, .copy-toast-leave-active { transition: opacity .16s ease, transform .16s ease; }
.copy-toast-enter-from, .copy-toast-leave-to { opacity: 0; transform: translateY(6px) scale(.96); }
.completed-dismiss { position: fixed; inset: 0; z-index: 54; background: transparent; }
.completed-drawer { position: fixed; top: calc(var(--safe-top) + 12px); bottom: var(--nav-clearance); left: max(16px, calc((100vw - 760px) / 2 + 16px)); z-index: 55; display: flex; flex-direction: column; width: min(80vw, 332px); overflow: hidden; border: 1px solid var(--glass-border); border-radius: 0 20px 20px 0; background: linear-gradient(145deg, rgba(238, 244, 255, .97), rgba(246, 242, 255, .97) 52%, rgba(234, 248, 247, .97)); box-shadow: 12px 0 34px rgba(38, 52, 96, .18); backdrop-filter: blur(26px) saturate(140%); -webkit-backdrop-filter: blur(26px) saturate(140%); }
[data-theme="dark"] .completed-drawer { background: linear-gradient(145deg, rgba(15, 23, 42, .97), rgba(21, 28, 50, .97) 52%, rgba(17, 33, 36, .97)); box-shadow: 12px 0 34px rgba(0, 0, 0, .38); }
.completed-head { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 8px; min-height: 46px; padding: 7px 8px 6px 12px; border-bottom: 1px solid var(--separator); }
.completed-head > div { display: flex; align-items: baseline; gap: 6px; }
.completed-head strong { color: var(--color-ink); font-size: 13px; font-weight: 650; }
.completed-head span { color: var(--color-muted); font-size: 12px; }
.completed-head button { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 9px; background: transparent; color: var(--color-muted); font-size: 20px; cursor: pointer; }
.completed-list { display: flex; flex: 1; flex-direction: column; gap: 6px; min-height: 0; padding: 7px; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
.completed-error { flex: none; margin: 7px 7px 0; padding: 7px 9px; border-radius: 10px; background: var(--danger-surface); color: var(--danger); font-size: 11px; line-height: 1.45; }
.completed-row { display: flex; flex: none; align-items: center; gap: 6px; padding: 9px 8px 9px 10px !important; border-radius: 15px !important; cursor: pointer; touch-action: pan-y; }
.completed-empty { padding: 34px 10px; color: var(--color-muted); font-size: 12px; text-align: center; }
.completed-pop-enter-active, .completed-pop-leave-active { transition: transform .2s cubic-bezier(.2, .8, .2, 1), opacity .16s ease; }
.completed-pop-enter-from, .completed-pop-leave-to { opacity: 0; transform: translateX(-16px) scale(.985); }
.modal-mask { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 18px; background: rgba(30, 41, 59, .32); backdrop-filter: blur(8px); }
.note-modal { width: min(100%, 430px); max-height: 88vh; overflow-y: auto; padding: 17px; border: 1px solid var(--glass-border); }
.note-modal-head { display: flex; align-items: center; gap: 10px; margin-bottom: 13px; }
.note-modal-icon { display: grid; place-items: center; flex: none; width: 38px; height: 38px; border-radius: 13px; background: rgba(79, 140, 255, .12); font-size: 19px; }
.note-modal-head > div { flex: 1; min-width: 0; }
.note-modal-head h2 { margin: 0 !important; color: var(--color-ink); font-size: 19px; line-height: 1.3; }
.note-modal-head p { margin: 2px 0 0; color: var(--color-muted); font-size: 10.5px; }
.note-modal-close { display: grid; place-items: center; flex: none; width: 31px; height: 31px; border: 0; border-radius: 10px; background: var(--control-bg); color: var(--color-muted); font-size: 21px; line-height: 1; cursor: pointer; }
.note-modal-fields { display: flex; flex-direction: column; gap: 11px; padding: 12px; border: 1px solid var(--glass-border); border-radius: 18px; background: var(--surface-tint); }
.note-modal label { display: flex; flex-direction: column; gap: 5px; color: var(--color-ink); font-size: 12px; font-weight: 650; }
.note-modal label em { color: var(--danger-ink); font-style: normal; }
.note-modal input, .note-modal textarea { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; outline: 0; background: var(--field-bg); padding: 10px 11px; color: var(--color-ink); font: inherit; font-size: 13px; font-weight: 400; line-height: 1.55; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .16); }
.note-modal input:focus, .note-modal textarea:focus { border-color: rgba(79, 140, 255, .56); box-shadow: 0 0 0 3px rgba(79, 140, 255, .11); }
.note-modal input { font-size: 14px; font-weight: 600; }
.note-modal textarea { min-height: 112px; resize: vertical; }
.form-error { margin-bottom: 10px; padding: 8px 10px; border-radius: 11px; background: var(--danger-surface); color: var(--danger-ink); font-size: 12px; }
.modal-actions { display: flex; justify-content: flex-end; gap: 9px; margin-top: 14px; }
.modal-actions .modal-button { flex: 0 1 104px; cursor: pointer; }
</style>
