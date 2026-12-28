<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import SettingInfo from '@/components/SettingInfo.vue';
import { setBackHandler } from '@/utils/backHandler';
import { useMemoStore } from '@/stores/memo';
import type { Category } from '@/types/models';
import {
  CATEGORY_CUSTOM_ICONS_SETTING_KEY,
  DEFAULT_CATEGORY_ICON,
  PRESET_CATEGORY_ICONS,
  addCustomCategoryIcon,
  parseCustomCategoryIcons,
  removeCustomCategoryIcon,
} from '@/constants/categoryIcons';

const memoStore = useMemoStore();

const showForm = ref(false);
const iconPickerOpen = ref(false);
const customIcons = ref<string[]>([]);
const addingCustomIcon = ref(false);
const customIconInput = ref('');
const customIconInputRef = ref<HTMLInputElement | null>(null);
const iconPickerError = ref('');
const savingCustomIcons = ref(false);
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
const iconOptions = computed(() => {
  const options = [...customIcons.value, ...PRESET_CATEGORY_ICONS];
  if (form.icon && !options.includes(form.icon)) options.unshift(form.icon);
  return [...new Set(options)];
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
  form.icon = DEFAULT_CATEGORY_ICON;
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
  form.icon = category.icon || DEFAULT_CATEGORY_ICON;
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
  closeIconPicker();
}

function resetIconPickerState() {
  addingCustomIcon.value = false;
  customIconInput.value = '';
  iconPickerError.value = '';
}

function openIconPicker() {
  resetIconPickerState();
  iconPickerOpen.value = true;
}

function closeIconPicker() {
  if (savingCustomIcons.value) return;
  iconPickerOpen.value = false;
  resetIconPickerState();
}

async function toggleAddCustomIcon() {
  if (savingCustomIcons.value) return;
  addingCustomIcon.value = !addingCustomIcon.value;
  customIconInput.value = '';
  iconPickerError.value = '';
  if (addingCustomIcon.value) {
    await nextTick();
    customIconInputRef.value?.focus();
  }
}

async function saveCustomIcons(next: string[]): Promise<boolean> {
  savingCustomIcons.value = true;
  iconPickerError.value = '';
  try {
    await getServiceRegistry().settings.set(CATEGORY_CUSTOM_ICONS_SETTING_KEY, JSON.stringify(next));
    customIcons.value = next;
    return true;
  } catch {
    iconPickerError.value = '保存自定义图标失败，请重试。';
    return false;
  } finally {
    savingCustomIcons.value = false;
  }
}

async function addCustomIcon() {
  if (savingCustomIcons.value) return;
  iconPickerError.value = '';
  const result = addCustomCategoryIcon(customIcons.value, customIconInput.value);
  if (!result.ok) {
    iconPickerError.value = result.error;
    return;
  }
  if (!(await saveCustomIcons(result.icons))) return;
  customIconInput.value = '';
  addingCustomIcon.value = true;
  await nextTick();
  customIconInputRef.value?.focus();
}

async function deleteCustomIcon(icon: string) {
  if (savingCustomIcons.value) return;
  const next = removeCustomCategoryIcon(customIcons.value, icon);
  if (!(await saveCustomIcons(next))) return;
  if (form.icon === icon) form.icon = DEFAULT_CATEGORY_ICON;
}

async function loadCustomIcons() {
  try {
    customIcons.value = parseCustomCategoryIcons(await getServiceRegistry().settings.get(CATEGORY_CUSTOM_ICONS_SETTING_KEY));
  } catch {
    customIcons.value = [];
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
    if (iconPickerOpen.value) { closeIconPicker(); return true; }
    if (showForm.value) { showForm.value = false; return true; }
    if (deletingCategory.value) { deletingCategory.value = null; return true; }
    return false;
  });
  void loadCustomIcons();
  void memoStore.initialize();
});
onBeforeUnmount(() => disposeBack?.());
</script>

<template>
  <section class="category-manager">
    <div class="section-heading">
      <div>
        <div class="heading-line"><h2>分类管理</h2><SettingInfo text="启用的分类会显示在备忘录首页和分类筛选中；可调整顺序、图标、颜色，停用或删除分类不会删除备忘录。" /></div>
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
          <button type="button" class="selected-icon-button" :style="{ backgroundColor: `${form.color}20`, color: form.color, borderColor: `${form.color}38` }" aria-label="选择分类图标" title="点击选择图标" @click="openIconPicker">{{ form.icon || DEFAULT_CATEGORY_ICON }}</button>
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

    <div v-if="iconPickerOpen" class="icon-picker-mask" @click.self="closeIconPicker">
      <div class="icon-picker-dialog" role="dialog" aria-modal="true" aria-label="选择分类图标">
        <div class="icon-picker-head">
          <div class="icon-dialog-title"><strong>选择分类图标</strong><SettingInfo text="自定义收藏排在最前，📁 为系统默认图标；点击关闭旁的 + 可以收藏一个自定义 emoji。" /></div>
          <div class="icon-picker-actions">
            <button type="button" class="icon-add-button" :class="{ active: addingCustomIcon }" :disabled="savingCustomIcons" :aria-expanded="addingCustomIcon" aria-label="添加自定义 emoji 图标" title="添加自定义 emoji" @click="toggleAddCustomIcon">＋</button>
            <button type="button" class="icon-close-button" :disabled="savingCustomIcons" aria-label="关闭图标选择" @click="closeIconPicker">×</button>
          </div>
        </div>
        <Transition name="emoji-add-pop">
          <form v-if="addingCustomIcon" class="emoji-add-row" @submit.prevent="addCustomIcon">
            <input ref="customIconInputRef" v-model="customIconInput" type="text" maxlength="32" enterkeyhint="done" autocomplete="off" placeholder="输入或粘贴一个 emoji，例如 🦊" aria-label="输入要收藏的 emoji 图标" />
            <button type="submit" :disabled="savingCustomIcons || !customIconInput.trim()">{{ savingCustomIcons ? '保存中…' : '添加' }}</button>
          </form>
        </Transition>
        <div v-if="iconPickerError" class="emoji-picker-error" role="alert">{{ iconPickerError }}</div>
        <div class="emoji-grid" role="group" aria-label="常用分类图标">
          <div v-for="emoji in iconOptions" :key="emoji" class="emoji-cell" :class="{ custom: customIcons.includes(emoji) }">
            <button type="button" class="emoji-option" :class="{ active: form.icon === emoji, default: emoji === DEFAULT_CATEGORY_ICON }" :disabled="savingCustomIcons" :aria-label="emoji === DEFAULT_CATEGORY_ICON ? '选择默认文件夹图标' : `选择图标 ${emoji}`" :aria-pressed="form.icon === emoji" :title="emoji === DEFAULT_CATEGORY_ICON ? '系统默认图标' : emoji" @click="chooseIcon(emoji)">{{ emoji }}</button>
            <button v-if="customIcons.includes(emoji)" type="button" class="emoji-delete-badge" :disabled="savingCustomIcons" :aria-label="`删除自定义图标 ${emoji}`" title="移除收藏" @click.stop="deleteCustomIcon(emoji)">×</button>
          </div>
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
