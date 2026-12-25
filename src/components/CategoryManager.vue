<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import { setBackHandler } from '@/utils/backHandler';
import { useMemoStore } from '@/stores/memo';
import type { Category } from '@/types/models';

const memoStore = useMemoStore();

const showForm = ref(false);
const editingId = ref<string | null>(null);
const formError = ref('');
const saving = ref(false);
const form = reactive({
  name: '',
  icon: '📁',
  color: '#0f766e',
  description: '',
  keywords: '',
  enabled: true,
});

const deletingCategory = ref<Category | null>(null);
const deleteMode = ref<'uncategorize' | 'transfer'>('uncategorize');
const transferTarget = ref('');
const affectedCount = ref(0);
const deleteError = ref('');
const deleting = ref(false);

const transferOptions = computed(() => {
  if (!deletingCategory.value) {
    return [];
  }
  return memoStore.enabledCategories.filter((item) => item.id !== deletingCategory.value?.id);
});

function resetForm() {
  form.name = '';
  form.icon = '📁';
  form.color = '#0f766e';
  form.description = '';
  form.keywords = '';
  form.enabled = true;
  formError.value = '';
}

function openCreate() {
  editingId.value = null;
  resetForm();
  showForm.value = true;
}

function openEdit(category: Category) {
  editingId.value = category.id;
  formError.value = '';
  form.name = category.name;
  form.icon = category.icon || '📁';
  form.color = category.color || '#0f766e';
  form.description = category.description;
  form.keywords = category.keywords;
  form.enabled = category.enabled === 1;
  showForm.value = true;
}

async function saveCategory() {
  formError.value = '';
  if (!form.name.trim()) {
    formError.value = '请填写分类名称。';
    return;
  }
  saving.value = true;
  try {
    const payload = {
      name: form.name,
      icon: form.icon,
      color: form.color,
      description: form.description,
      keywords: form.keywords,
      enabled: form.enabled,
    };
    if (editingId.value) {
      await memoStore.updateCategory(editingId.value, payload);
    } else {
      await memoStore.createCategory(payload);
    }
    showForm.value = false;
  } catch (cause) {
    formError.value = cause instanceof Error ? cause.message : '保存分类失败。';
  } finally {
    saving.value = false;
  }
}

async function openDelete(category: Category) {
  deletingCategory.value = category;
  deleteMode.value = 'uncategorize';
  transferTarget.value = '';
  deleteError.value = '';
  try {
    affectedCount.value = await getServiceRegistry().category.countMemos(category.id);
  } catch {
    affectedCount.value = 0;
  }
}

function closeDelete() {
  if (deleting.value) {
    return;
  }
  deletingCategory.value = null;
}

async function confirmDelete() {
  if (!deletingCategory.value) {
    return;
  }
  deleteError.value = '';
  if (deleteMode.value === 'transfer' && !transferTarget.value) {
    deleteError.value = '请选择一个其他分类作为转移目标。';
    return;
  }
  deleting.value = true;
  try {
    await memoStore.deleteCategory(
      deletingCategory.value.id,
      deleteMode.value,
      deleteMode.value === 'transfer' ? transferTarget.value : null,
    );
    deletingCategory.value = null;
  } catch (cause) {
    deleteError.value = cause instanceof Error ? cause.message : '删除分类失败。';
  } finally {
    deleting.value = false;
  }
}

let disposeBack: (() => void) | null = null;
onMounted(() => {
  disposeBack = setBackHandler(() => {
    if (showForm.value) { showForm.value = false; return true; }
    if (deletingCategory.value) { deletingCategory.value = null; return true; }
    return false;
  });
  void memoStore.initialize();
});
onBeforeUnmount(() => disposeBack?.());
</script>

<template>
  <section class="category-manager">
    <div class="section-heading">
      <div>
        <h2>分类管理</h2>
        <p>启用的分类会显示在备忘录首页，可调整顺序、图标和颜色。</p>
      </div>
      <button type="button" class="button button-primary small" @click="openCreate">＋ 新增分类</button>
    </div>

    <div v-if="memoStore.categories.length === 0" class="empty-card">
      还没有分类。创建后可以在备忘录里归类，也能按分类筛选。
    </div>

    <div v-else class="category-list">
      <article v-for="(category, index) in memoStore.categories" :key="category.id" class="category-row" :class="{ disabled: !category.enabled }">
        <div class="category-main">
          <span class="category-icon" :style="{ backgroundColor: `${category.color}1c`, color: category.color }">{{ category.icon }}</span>
          <div class="category-text">
            <div class="category-name-line">
              <strong>{{ category.name }}</strong>
              <span v-if="!category.enabled" class="state-tag">已停用</span>
            </div>
            <p v-if="category.description">{{ category.description }}</p>
            <p v-else class="muted">暂无描述</p>
            <span v-if="category.keywords" class="keywords">关键词：{{ category.keywords }}</span>
          </div>
        </div>
        <div class="row-actions">
          <button type="button" class="icon-button" :disabled="index === 0" aria-label="上移" @click="memoStore.moveCategory(category.id, 'up')">↑</button>
          <button type="button" class="icon-button" :disabled="index === memoStore.categories.length - 1" aria-label="下移" @click="memoStore.moveCategory(category.id, 'down')">↓</button>
          <button type="button" class="text-action" @click="openEdit(category)">编辑</button>
          <button type="button" class="text-action danger" @click="openDelete(category)">删除</button>
        </div>
      </article>
    </div>

    <div v-if="showForm" class="modal-mask" @click.self="showForm = false">
      <form class="modal-card" @submit.prevent="saveCategory">
        <h3>{{ editingId ? '编辑分类' : '新增分类' }}</h3>
        <div v-if="formError" class="modal-error">{{ formError }}</div>
        <label class="modal-field">
          <span>名称 <em>*</em></span>
          <input v-model="form.name" type="text" maxlength="30" placeholder="例如：工作、生活、学习" autofocus />
        </label>
        <div class="modal-grid">
          <label class="modal-field">
            <span>图标</span>
            <input v-model="form.icon" type="text" maxlength="8" placeholder="📁" />
          </label>
          <label class="modal-field">
            <span>颜色</span>
            <input v-model="form.color" type="color" class="color-input" />
          </label>
        </div>
        <label class="modal-field">
          <span>描述</span>
          <textarea v-model="form.description" rows="2" placeholder="这个分类用来记录什么"></textarea>
        </label>
        <label class="modal-field">
          <span>关键词</span>
          <input v-model="form.keywords" type="text" placeholder="用逗号或空格分隔，例如：开会, 项目, 汇报" />
        </label>
        <label class="check-row">
          <input v-model="form.enabled" type="checkbox" />
          <span>启用此分类并显示在首页导航</span>
        </label>
        <div class="modal-actions">
          <button type="button" class="button button-secondary" :disabled="saving" @click="showForm = false">取消</button>
          <button type="submit" class="button button-primary" :disabled="saving">{{ saving ? '保存中…' : '保存' }}</button>
        </div>
      </form>
    </div>

    <div v-if="deletingCategory" class="modal-mask" @click.self="closeDelete">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="删除分类">
        <h3>删除“{{ deletingCategory.name }}”</h3>
        <p class="modal-desc">这个分类下有 {{ affectedCount }} 条备忘录。删除分类不会删除备忘录或提醒。</p>
        <div v-if="deleteError" class="modal-error">{{ deleteError }}</div>
        <label class="choice-row" :class="{ selected: deleteMode === 'uncategorize' }">
          <input v-model="deleteMode" type="radio" value="uncategorize" />
          <span><strong>转为未分类</strong><small>推荐。原备忘录保留，分类清空。</small></span>
        </label>
        <label class="choice-row" :class="{ selected: deleteMode === 'transfer' }">
          <input v-model="deleteMode" type="radio" value="transfer" :disabled="transferOptions.length === 0" />
          <span><strong>转移到其他分类</strong><small>{{ transferOptions.length ? '选择另一个已启用的分类接收这些备忘录。' : '没有其他可用分类。' }}</small></span>
        </label>
        <select v-if="deleteMode === 'transfer'" v-model="transferTarget" class="transfer-select">
          <option value="">请选择目标分类</option>
          <option v-for="category in transferOptions" :key="category.id" :value="category.id">{{ category.icon }} {{ category.name }}</option>
        </select>
        <div class="modal-actions">
          <button type="button" class="button button-secondary" :disabled="deleting" @click="closeDelete">取消删除</button>
          <button type="button" class="button button-danger" :disabled="deleting" @click="confirmDelete">{{ deleting ? '删除中…' : '确认删除' }}</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.section-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 13px;
}

.section-heading h2 {
  margin: 0 0 3px;
  color: var(--color-navy);
  font-size: 18px;
}

.section-heading p {
  margin: 0;
  color: var(--color-muted);
  font-size: 12px;
  line-height: 1.55;
}

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 9px 15px;
  cursor: pointer;
}

.button.small {
  padding: 7px 11px;
  font-size: 12px;
  white-space: nowrap;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.button-primary {
  background: var(--color-brand);
  color: #fff;
}

.button-secondary {
  border-color: var(--color-line);
  background: #fff;
  color: var(--color-ink);
}

.button-danger {
  border-color: #f3c1bc;
  background: #fff5f4;
  color: #b42318;
}

.empty-card {
  padding: 24px 16px;
  border: 1px dashed var(--color-line);
  border-radius: 12px;
  color: var(--color-muted);
  text-align: center;
  font-size: 13px;
}

.category-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.category-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--color-line);
  border-radius: 12px;
  background: #fff;
}

.category-row.disabled {
  opacity: 0.7;
}

.category-main {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
}

.category-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  border-radius: 11px;
  font-size: 20px;
}

.category-text {
  min-width: 0;
}

.category-name-line {
  display: flex;
  align-items: center;
  gap: 7px;
}

.category-text strong {
  color: var(--color-navy);
  font-size: 14px;
}

.state-tag {
  padding: 1px 6px;
  border-radius: 999px;
  background: #e9edf1;
  color: var(--color-muted);
  font-size: 10px;
}

.category-text p {
  margin: 3px 0 0;
  color: var(--color-muted);
  font-size: 12px;
  line-height: 1.45;
}

.category-text p.muted {
  opacity: 0.75;
}

.keywords {
  display: block;
  margin-top: 4px;
  overflow: hidden;
  color: var(--color-brand);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-actions {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
  gap: 3px;
}

.icon-button {
  width: 27px;
  height: 27px;
  border: 1px solid var(--color-line);
  border-radius: 7px;
  background: #fff;
  color: var(--color-muted);
  cursor: pointer;
}

.icon-button:disabled {
  cursor: not-allowed;
  opacity: 0.35;
}

.text-action {
  border: 0;
  background: transparent;
  padding: 4px 5px;
  color: var(--color-brand);
  font-size: 12px;
  cursor: pointer;
}

.text-action.danger {
  color: #b42318;
}

.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 18px;
  background: rgb(16 24 40 / 45%);
  backdrop-filter: blur(2px);
}

.modal-card {
  width: min(100%, 430px);
  max-height: 88vh;
  overflow-y: auto;
  padding: 18px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 20px 50px rgb(16 24 40 / 25%);
}

.modal-card h3 {
  margin: 0 0 13px;
  color: var(--color-navy);
  font-size: 18px;
}

.modal-desc {
  margin: -3px 0 13px;
  color: var(--color-muted);
  font-size: 13px;
  line-height: 1.6;
}

.modal-error {
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #fff3f2;
  color: #b42318;
  font-size: 12px;
}

.modal-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-bottom: 11px;
  font-size: 12px;
  font-weight: 600;
}

.modal-field em {
  color: #b42318;
  font-style: normal;
}

.modal-field input,
.modal-field textarea,
.modal-field select,
.transfer-select {
  width: 100%;
  border: 1px solid var(--color-line);
  border-radius: 9px;
  outline: 0;
  background: #fff;
  padding: 9px 10px;
  color: var(--color-ink);
  font: inherit;
  font-weight: 400;
}

.modal-field input:focus,
.modal-field textarea:focus,
.transfer-select:focus {
  border-color: var(--color-brand);
}

.modal-grid {
  display: grid;
  grid-template-columns: 1fr 0.6fr;
  gap: 10px;
}

.color-input {
  height: 39px;
  padding: 3px !important;
}

.check-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 2px 0 15px;
  color: var(--color-ink);
  font-size: 13px;
}

.choice-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin-bottom: 8px;
  padding: 10px;
  border: 1px solid var(--color-line);
  border-radius: 10px;
  cursor: pointer;
}

.choice-row.selected {
  border-color: var(--color-brand);
  background: #f2faf8;
}

.choice-row span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.choice-row strong {
  font-size: 13px;
}

.choice-row small {
  color: var(--color-muted);
  font-size: 11px;
  line-height: 1.45;
}

.transfer-select {
  margin: 2px 0 6px;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 9px;
  margin-top: 14px;
}

@media (max-width: 520px) {
  .category-row {
    align-items: stretch;
    flex-direction: column;
  }

  .row-actions {
    justify-content: flex-end;
  }
}
</style>