<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import GlassOptionPicker from '@/components/GlassOptionPicker.vue';
import { getServiceRegistry } from '@/services/runtime';
import { useUiStore } from '@/stores/ui';
import { formatDateTime } from '@/utils/format';
import type { QuickNote } from '@/services';
import type { Category } from '@/types/models';

const route = useRoute();
const router = useRouter();
const ui = useUiStore();
const note = ref<QuickNote | null>(null);
const loading = ref(true);
const busy = ref(false);
const editing = ref(false);
const editTitle = ref('');
const editContent = ref('');
const editCategoryId = ref('');
const categories = ref<Category[]>([]);
const error = ref('');
const noteId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''));
const noteCategory = computed(() => note.value?.categoryId ? categories.value.find((category) => category.id === note.value?.categoryId) ?? null : null);
const categoryPickerOptions = computed(() => {
  const options = categories.value.filter((category) => category.enabled === 1 || category.id === note.value?.categoryId).map((category) => ({
    value: category.id, label: category.name, icon: category.icon || '📁', description: category.enabled === 1 ? category.description || '便签分类' : '该分类已停用',
  }));
  return [{ value: '', label: '未分类', icon: '📁', description: '不归入任何分类' }, ...options];
});

async function loadNote() {
  loading.value = true;
  error.value = '';
  try {
    [note.value, categories.value] = await Promise.all([
      getServiceRegistry().quickNotes.findById(noteId.value),
      getServiceRegistry().category.listAll(),
    ]);
    if (!note.value || note.value.deletedAt !== null) {
      note.value = null;
      error.value = '便签不存在或已被删除。';
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载便签失败。';
  } finally {
    loading.value = false;
  }
}

function startEdit() {
  if (!note.value) return;
  editTitle.value = note.value.title;
  editContent.value = note.value.content;
  editCategoryId.value = note.value.categoryId ?? '';
  error.value = '';
  editing.value = true;
}

async function saveEdit() {
  if (!note.value || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const updated = await getServiceRegistry().quickNotes.update(note.value.id, editTitle.value, editContent.value, editCategoryId.value || null);
    if (!updated) throw new Error('便签不存在或已被删除。');
    note.value = updated;
    editing.value = false;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存便签失败。';
  } finally {
    busy.value = false;
  }
}

async function toggleArchive() {
  if (!note.value || busy.value) return;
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

async function removeNote() {
  if (!note.value || busy.value) return;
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

onMounted(loadNote);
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
      <article v-if="!editing" class="detail-card note-card glass-surface" :class="{ completed: note.archivedAt !== null }">
        <div class="title-row">
          <h2>{{ note.title }}</h2>
          <div class="badges">
            <span v-if="noteCategory" class="status-badge category">{{ noteCategory.icon }} {{ noteCategory.name }}</span>
            <span v-if="note.pinnedAt !== null" class="status-badge pinned">已置顶</span>
            <span class="status-badge" :class="{ done: note.archivedAt !== null }">{{ note.archivedAt !== null ? '已完成' : '进行中' }}</span>
          </div>
        </div>
        <p class="content">{{ note.content || '没有正文内容' }}</p>
        <dl class="detail-list">
          <div class="detail-item"><dt>创建时间</dt><dd>{{ formatDateTime(note.createdAt) }}</dd></div>
          <div class="detail-item"><dt>更新时间</dt><dd>{{ formatDateTime(note.updatedAt) }}</dd></div>
          <div class="detail-item"><dt>完成时间</dt><dd>{{ note.archivedAt ? formatDateTime(note.archivedAt) : '未完成' }}</dd></div>
        </dl>
      </article>

      <article v-else class="detail-card note-card glass-surface edit-card">
        <label><span>主题</span><input v-model="editTitle" type="text" maxlength="60" /></label>
        <label><span>内容</span><textarea v-model="editContent" rows="9"></textarea></label>
        <div class="edit-field"><span>分类</span><GlassOptionPicker v-model="editCategoryId" :options="categoryPickerOptions" title="选择便签分类" placeholder="未分类" /></div>
      </article>

      <div v-if="editing" class="action-grid two-actions">
        <button type="button" class="button button-secondary" :disabled="busy" @click="editing = false">取消</button>
        <button type="button" class="button button-primary" :disabled="busy" @click="saveEdit">{{ busy ? '保存中…' : '保存' }}</button>
      </div>
      <div v-else class="action-grid">
        <button type="button" class="button button-primary" :disabled="busy" @click="toggleArchive">{{ note.archivedAt === null ? '标记完成' : '重新打开' }}</button>
        <button type="button" class="button button-secondary" :disabled="busy" @click="startEdit">编辑</button>
        <button type="button" class="button button-secondary" @click="router.push({ name: 'notes' })">返回列表</button>
        <button type="button" class="button button-danger" :disabled="busy" @click="removeNote">删除</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.note-detail-page { padding-bottom: calc(var(--nav-clearance) + 24px); }
.detail-header { display: flex; align-items: center; gap: 10px; margin-bottom: 13px; }
.detail-header .page-title { margin: 0; }
.back-button { width: 36px; height: 36px; border: 1px solid var(--glass-border); border-radius: 12px; background: var(--glass-bg); color: var(--color-navy); font-size: 28px; line-height: 1; cursor: pointer; box-shadow: var(--glass-shadow); }
.error-banner { margin-bottom: 12px; padding: 10px 13px; border-radius: 16px; color: var(--danger-ink); font-size: 13px; }
.note-card { padding: 20px 18px; border-radius: 24px; }
.note-card.completed .content { opacity: .72; }
.title-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.title-row h2 { flex: 1; min-width: 0; margin: 0; color: var(--color-ink); font-size: 22px; line-height: 1.35; }
.badges { display: flex; flex: none; flex-wrap: wrap; justify-content: flex-end; gap: 5px; }
.status-badge { padding: 3px 9px; border-radius: 999px; background: rgba(79, 140, 255, .13); color: var(--accent); font-size: 11px; font-weight: 650; }
.status-badge.pinned { background: rgba(168, 85, 247, .13); color: #8b5cf6; }
.status-badge.done { background: rgba(16, 155, 128, .14); color: #0f9b82; }
.status-badge.category { background: rgba(79, 110, 247, .12); color: var(--accent); }
.content { min-height: 78px; margin: 18px 0 8px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--color-ink); font-size: 15px; line-height: 1.8; }
.detail-list { margin: 10px 0 0; }
.detail-item { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 10px 0; border-top: 1px solid var(--separator); }
.detail-item dt { color: var(--color-muted); font-size: 12px; }
.detail-item dd { margin: 0; color: var(--color-ink); font-size: 12.5px; text-align: right; }
.edit-card { display: flex; flex-direction: column; gap: 13px; }
.edit-card label, .edit-field { display: flex; flex-direction: column; gap: 6px; color: var(--color-ink); font-size: 12.5px; font-weight: 650; }
.edit-card input, .edit-card textarea { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; outline: 0; background: var(--field-bg); padding: 11px 12px; color: var(--color-ink); font: inherit; font-weight: 400; }
.edit-card textarea { resize: vertical; line-height: 1.65; }
.edit-card input:focus, .edit-card textarea:focus { border-color: rgba(79, 140, 255, .58); box-shadow: 0 0 0 3px rgba(79, 140, 255, .12); }
.action-grid { display: grid; grid-template-columns: 1.15fr .8fr 1fr .72fr; gap: 9px; margin-top: 14px; }
.action-grid.two-actions { grid-template-columns: 1fr 1fr; }
.button { display: flex; align-items: center; justify-content: center; min-height: 42px; padding: 9px 10px; border: 1px solid var(--glass-border); border-radius: 15px; background: var(--glass-bg-strong); color: var(--color-ink); font-size: 12.5px; font-weight: 650; cursor: pointer; box-shadow: var(--glass-shadow); }
.button-primary { border-color: transparent; background: var(--accent); color: #fff; box-shadow: 0 8px 20px rgba(79, 110, 247, .24); }
.button-danger { border-color: rgba(224, 98, 107, .25); background: var(--danger-surface); color: var(--danger-ink); }
.button:disabled { opacity: .55; cursor: wait; }
[data-theme="dark"] .status-badge.done { color: #6fd8c4; }
@media (max-width: 390px) { .action-grid { grid-template-columns: repeat(2, 1fr); } }
</style>
