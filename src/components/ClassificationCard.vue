<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { getServiceRegistry } from '@/services/runtime';
import type { Category, CategorySuggestion, Memo } from '@/types/models';

const props = defineProps<{ suggestionId: string }>();
const emit = defineEmits<{ (event: 'changed'): void }>();

const router = useRouter();
const suggestion = ref<CategorySuggestion | null>(null);
const memo = ref<Memo | null>(null);
const categories = ref<Category[]>([]);
const adjusting = ref(false);
const selectedCategory = ref('');
const now = ref(Date.now());
const error = ref('');
const busy = ref(false);
let frame = 0;

const remainingMs = computed(() => {
  if (!suggestion.value) {
    return 0;
  }
  return Math.max(0, suggestion.value.expiresAt - now.value);
});

const remainingSeconds = computed(() => Math.ceil(remainingMs.value / 1000));

async function load() {
  const services = getServiceRegistry();
  suggestion.value = await services.classification.findById(props.suggestionId);
  if (!suggestion.value) {
    emit('changed');
    return;
  }
  memo.value = await services.memo.findById(suggestion.value.memoId);
  categories.value = await services.category.listEnabled();
  now.value = Date.now();
}

function tick() {
  now.value = Date.now();
  if (remainingMs.value <= 0) {
    emit('changed');
    return;
  }
  frame = requestAnimationFrame(tick);
}

async function accept() {
  busy.value = true;
  error.value = '';
  try {
    await getServiceRegistry().classification.accept(props.suggestionId);
    emit('changed');
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '接受分类失败。';
  } finally {
    busy.value = false;
  }
}

function editMemo() {
  if (memo.value) {
    void router.push({ name: 'memo-detail', params: { id: memo.value.id } });
  }
}

async function adjust() {
  busy.value = true;
  error.value = '';
  try {
    await getServiceRegistry().classification.adjust(props.suggestionId, selectedCategory.value || null);
    emit('changed');
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '调整分类失败。';
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  void load();
  frame = requestAnimationFrame(tick);
});

onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
});
</script>

<template>
  <div v-if="suggestion && memo" class="classification-card">
    <div class="headline">✓ 备忘录创建成功</div>
    <div class="memo-title">{{ memo.title }}</div>
    <div class="recommend">
      AI 推荐分类：
      <strong>{{ categories.find((item) => item.id === suggestion?.suggestedCategoryId)?.name ?? '未分类' }}</strong>
    </div>
    <div v-if="error" class="error">{{ error }}</div>

    <div v-if="adjusting" class="adjust-row">
      <select v-model="selectedCategory" aria-label="选择分类">
        <option value="">未分类</option>
        <option v-for="category in categories" :key="category.id" :value="category.id">{{ category.icon }} {{ category.name }}</option>
      </select>
      <button type="button" class="button button-secondary" :disabled="busy" @click="adjust">确定</button>
    </div>

    <div class="actions">
      <button type="button" class="button button-primary" :disabled="busy" @click="accept">接受</button>
      <button type="button" class="button button-secondary" :disabled="busy" @click="editMemo">查看详情</button>
      <button type="button" class="button button-secondary" :disabled="busy" @click="adjusting = !adjusting">调整分类</button>
    </div>
    <div class="countdown">{{ remainingSeconds }} 秒后自动接受</div>
  </div>
</template>

<style scoped>
.classification-card { padding: 14px; border: 1px solid #bfe3dd; border-radius: 14px; background: #f2faf8; }
.headline { color: var(--color-brand); font-weight: 700; }
.memo-title { margin: 5px 0 7px; color: var(--color-navy); font-size: calc(15px * var(--font-scale-body)); }
.recommend { color: var(--color-muted); font-size: calc(13px * var(--font-scale-control)); }
.recommend strong { color: var(--color-ink); }
.error { margin-top: 7px; color: #b42318; font-size: calc(12px * var(--font-scale-control)); }
.adjust-row { display: flex; gap: 8px; margin-top: 10px; }
.adjust-row select { flex: 1; border: 1px solid var(--color-line); border-radius: 9px; padding: 8px; }
.actions { display: flex; gap: 8px; margin-top: 12px; }
.button { border: 1px solid transparent; border-radius: 9px; padding: 8px 13px; cursor: pointer; }
.button:disabled { opacity: 0.6; cursor: not-allowed; }
.button-primary { background: var(--color-brand); color: #fff; }
.button-secondary { border-color: var(--color-line); background: #fff; color: var(--color-ink); }
.countdown { margin-top: 8px; color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); }
</style>
