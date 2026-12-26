<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import { setBackHandler } from '@/utils/backHandler';
import { useMemoStore } from '@/stores/memo';
import type { Category } from '@/types/models';

const memoStore = useMemoStore();

const PRESET_ICONS = [
  // 默认与工作
  '📁', '💼', '💻', '📚', '📝', '✅',
  '📅', '⏰', '🎯', '💡', '📞', '✉️',
  '🖥️', '⌨️', '🖨️', '📊', '📈', '📋',
  '📌', '📎', '🗂️', '🏢', '🕘', '🗓️',
  // 学习与科研
  '📖', '✏️', '🖊️', '🖍️', '🧠', '🧪',
  '🧬', '🧮', '📐', '📏', '🗺️', '🌐',
  '🏫', '🔭',
  // 生活与出行
  '🏠', '🛒', '💰', '🧾', '📦', '🛍️',
  '🏡', '🛋️', '🛏️', '🚿', '🧹', '🧺',
  '🧳', '🚌', '🚇', '🚲',
  '🍽️', '☕', '🚗', '✈️', '🏃', '💪',
  '🏥', '💊', '🎓', '🔬', '🎨', '🎮',
  '🎵', '🎬', '🎉', '❤️', '🌱', '⭐',
];

const showForm = ref(false);
const iconPickerOpen = ref(false);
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
const iconOptions = computed(() => PRESET_ICONS.includes(form.icon)
  ? PRESET_ICONS
  : [PRESET_ICONS[0] as string, form.icon, ...PRESET_ICONS.slice(1)]);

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
  iconPickerOpen.value = false;
  resetForm();
  showForm.value = true;
}

function openEdit(category: Category) {
  editingId.value = category.id;
  iconPickerOpen.value = false;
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
    iconPickerOpen.value = false;
  } catch (cause) {
    formError.value = cause instanceof Error ? cause.message : '保存分类失败。';
  } finally {
    saving.value = false;
  }
}

function chooseIcon(icon: string) {
  form.icon = icon;
  iconPickerOpen.value = false;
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
    if (iconPickerOpen.value) { iconPickerOpen.value = false; return true; }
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

    <div v-if="memoStore.categories.length === 0" class="empty-card glass-surface">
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
        <div class="category-actions">
          <button type="button" class="category-action order" :disabled="index === 0" aria-label="上移" title="上移" @click="memoStore.moveCategory(category.id, 'up')">↑</button>
          <button type="button" class="category-action order" :disabled="index === memoStore.categories.length - 1" aria-label="下移" title="下移" @click="memoStore.moveCategory(category.id, 'down')">↓</button>
          <button type="button" class="category-action" @click="openEdit(category)">编辑</button>
          <button type="button" class="category-action danger" @click="openDelete(category)">删除</button>
        </div>
      </article>
    </div>

    <div v-if="showForm" class="modal-mask" @click.self="showForm = false">
      <form class="modal-card" @submit.prevent="saveCategory">
        <h3>{{ editingId ? '编辑分类' : '新增分类' }}</h3>
        <div v-if="formError" class="modal-error">{{ formError }}</div>
        <div class="category-identity-row">
          <button type="button" class="selected-icon-button" :style="{ backgroundColor: `${form.color}20`, color: form.color, borderColor: `${form.color}38` }" aria-label="选择分类图标" title="点击选择图标" @click="iconPickerOpen = true">{{ form.icon || '📁' }}</button>
          <label class="modal-field category-name-field">
            <span>名称 <em>*</em></span>
            <input v-model="form.name" type="text" maxlength="30" placeholder="例如：工作、生活、学习" autofocus />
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

    <div v-if="iconPickerOpen" class="icon-picker-mask" @click.self="iconPickerOpen = false">
      <div class="icon-picker-dialog" role="dialog" aria-modal="true" aria-label="选择分类图标">
        <div class="icon-picker-head"><div><strong>选择分类图标</strong><small>第一个文件夹为默认图标</small></div><button type="button" aria-label="关闭图标选择" @click="iconPickerOpen = false">×</button></div>
        <div class="emoji-grid" role="group" aria-label="常用分类图标">
          <button v-for="emoji in iconOptions" :key="emoji" type="button" class="emoji-option" :class="{ active: form.icon === emoji, default: emoji === '📁' }" :aria-label="emoji === '📁' ? '选择默认文件夹图标' : `选择图标 ${emoji}`" :aria-pressed="form.icon === emoji" :title="emoji === '📁' ? '默认图标' : emoji" @click="chooseIcon(emoji)">{{ emoji }}</button>
        </div>
      </div>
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

<style scoped src="./category-manager.css"></style>
