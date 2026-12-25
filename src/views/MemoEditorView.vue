<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getServiceRegistry } from '@/services/runtime';
import { useMemoStore } from '@/stores/memo';
import type { MemoPriority } from '@/types/models';
import { fromDateTimeLocal, resolveTimezone, toDateTimeLocal } from '@/utils/format';

const route = useRoute();
const router = useRouter();
const memoStore = useMemoStore();

const memoId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null));
const isEdit = computed(() => Boolean(memoId.value));
const loading = ref(true);
const saving = ref(false);
const error = ref('');
const originalCategoryId = ref<string | null>(null);

const form = reactive({
  title: '',
  content: '',
  remarks: '',
  categoryId: '',
  scheduledAt: '',
  reminderEnabled: false,
  repeatRule: 'none',
  priority: 'normal' as MemoPriority,
});

const categoryOptions = computed(() => {
  const options = [...memoStore.enabledCategories];
  if (originalCategoryId.value && !options.some((item) => item.id === originalCategoryId.value)) {
    const current = memoStore.categories.find((item) => item.id === originalCategoryId.value);
    if (current) {
      options.unshift(current);
    }
  }
  return options;
});

async function save() {
  error.value = '';
  const title = form.title.trim();
  if (!title) {
    error.value = '请填写标题。';
    return;
  }
  saving.value = true;
  try {
    const scheduledAt = fromDateTimeLocal(form.scheduledAt);
    const timezone = scheduledAt ? resolveTimezone() : null;
    const payload = {
      title,
      content: form.content,
      remarks: form.remarks,
      categoryId: form.categoryId || null,
      scheduledAt,
      timezone,
      priority: form.priority,
    };
    const saved = isEdit.value && memoId.value
      ? await memoStore.updateMemo(memoId.value, payload)
      : await memoStore.createMemo({ ...payload, source: 'manual' });
    if (!saved) {
      error.value = '备忘录不存在或已被删除。';
      return;
    }
    if (form.reminderEnabled && saved.scheduledAt) {
      await getServiceRegistry().reminder.schedule(saved.id, saved.scheduledAt, form.repeatRule === 'none' ? null : form.repeatRule);
    } else {
      await getServiceRegistry().reminder.cancelByMemoId(saved.id);
    }
    await router.replace({ name: 'memo-detail', params: { id: saved.id } });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败，请重试。';
  } finally {
    saving.value = false;
  }
}

function goBack() {
  if (isEdit.value && memoId.value) {
    void router.push({ name: 'memo-detail', params: { id: memoId.value } });
  } else {
    void router.push({ name: 'memo' });
  }
}

onMounted(async () => {
  try {
    await memoStore.initialize();
    if (memoId.value) {
      const memo = await getServiceRegistry().memo.findById(memoId.value);
      if (!memo) {
        error.value = '备忘录不存在或已被删除。';
        return;
      }
      originalCategoryId.value = memo.categoryId;
      form.title = memo.title;
      form.content = memo.content;
      form.remarks = memo.remarks;
      form.categoryId = memo.categoryId ?? '';
      form.scheduledAt = toDateTimeLocal(memo.scheduledAt);
      const reminder = await getServiceRegistry().reminder.findByMemoId(memo.id);
      form.reminderEnabled = reminder?.status === 'scheduled';
      form.repeatRule = reminder?.repeatRule ?? 'none';
      form.priority = memo.priority;
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载失败。';
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <section class="page editor-page">
    <header class="editor-header">
      <button type="button" class="back-button" aria-label="返回" @click="goBack">‹</button>
      <div>
        <h1 class="page-title">{{ isEdit ? '编辑备忘录' : '新增备忘录' }}</h1>
        <p class="page-subtitle">标题必填，其余信息按需填写。</p>
      </div>
    </header>

    <div v-if="error" class="error-banner">{{ error }}</div>
    <div v-if="loading" class="card">正在加载…</div>

    <form v-else class="form-card" @submit.prevent="save">
      <label class="field">
        <span class="field-label">标题 <em>*</em></span>
        <input v-model="form.title" type="text" maxlength="120" placeholder="例如：下午三点去超市买东西" autofocus />
      </label>

      <label class="field">
        <span class="field-label">内容</span>
        <textarea v-model="form.content" rows="5" placeholder="补充详细说明（可选）"></textarea>
      </label>

      <div class="field-row">
        <label class="field">
          <span class="field-label">分类</span>
          <select v-model="form.categoryId">
            <option value="">未分类</option>
            <option v-for="category in categoryOptions" :key="category.id" :value="category.id">
              {{ category.icon }} {{ category.name }}{{ category.enabled ? '' : '（已停用）' }}
            </option>
          </select>
        </label>

        <label class="field">
          <span class="field-label">优先级</span>
          <select v-model="form.priority">
            <option value="normal">普通</option>
            <option value="important">重要</option>
            <option value="urgent">紧急</option>
          </select>
        </label>
      </div>

      <label class="field">
        <span class="field-label">计划执行时间</span>
        <input v-model="form.scheduledAt" type="datetime-local" />
      </label>

      <div class="reminder-note">
        原生提醒、重复规则和提醒确认将在后续阶段接入；当前版本先保存计划时间。
      </div>

      <label class="field">
        <span class="field-label">备注</span>
        <textarea v-model="form.remarks" rows="3" placeholder="补充备注（可选）"></textarea>
      </label>

      <div class="form-actions">
        <button type="button" class="button button-secondary" :disabled="saving" @click="goBack">取消</button>
        <button type="submit" class="button button-primary" :disabled="saving">{{ saving ? '保存中…' : '保存备忘录' }}</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.editor-page {
  padding-bottom: calc(88px + var(--safe-bottom));
}

.editor-header {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 12px;
}

.back-button {
  width: 36px;
  height: 36px;
  margin-top: 2px;
  border: 1px solid var(--color-line);
  border-radius: 10px;
  background: var(--color-surface);
  color: var(--color-navy);
  font-size: 28px;
  line-height: 1;
  cursor: pointer;
}

.editor-header .page-subtitle {
  margin-bottom: 0;
}

.error-banner {
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px solid #f3c1bc;
  border-radius: 10px;
  background: #fff3f2;
  color: #b42318;
  font-size: 13px;
}

.form-card {
  display: flex;
  flex-direction: column;
  gap: 15px;
  padding: 17px;
  border: 1px solid var(--color-line);
  border-radius: 16px;
  background: var(--color-surface);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.field-label {
  color: var(--color-ink);
  font-size: 13px;
  font-weight: 600;
}

.field-label em {
  color: #b42318;
  font-style: normal;
}

.field input,
.field textarea,
.field select {
  width: 100%;
  border: 1px solid var(--color-line);
  border-radius: 10px;
  outline: 0;
  background: #fff;
  padding: 10px 11px;
  color: var(--color-ink);
}

.field textarea {
  resize: vertical;
  line-height: 1.55;
}

.field input:focus,
.field textarea:focus,
.field select:focus {
  border-color: var(--color-brand);
  box-shadow: 0 0 0 3px rgb(15 118 110 / 10%);
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 0.7fr;
  gap: 12px;
}

.reminder-note {
  padding: 9px 11px;
  border-radius: 9px;
  background: var(--color-bg);
  color: var(--color-muted);
  font-size: 12px;
  line-height: 1.55;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 3px;
}

.button {
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 9px 17px;
  cursor: pointer;
}

.button:disabled {
  cursor: not-allowed;
  opacity: 0.65;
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
</style>