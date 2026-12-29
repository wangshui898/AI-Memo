<script setup lang="ts">
import type { Category } from '@/types/models';

defineProps<{
  categories: Category[];
  selected: string;
}>();

const emit = defineEmits<{
  (event: 'select', value: string): void;
}>();
</script>

<template>
  <div v-if="categories.length > 0" class="category-nav" role="tablist" aria-label="分类筛选">
    <button
      type="button"
      class="category-pill"
      :class="{ active: selected === 'all' }"
      @click="emit('select', 'all')"
    >
      全部
    </button>
    <button
      v-for="category in categories"
      :key="category.id"
      type="button"
      class="category-pill"
      :class="{ active: selected === category.id }"
      @click="emit('select', category.id)"
    >
      <span class="category-icon" :style="{ color: category.color }">{{ category.icon }}</span>
      {{ category.name }}
    </button>
    <button
      type="button"
      class="category-pill"
      :class="{ active: selected === 'uncategorized' }"
      @click="emit('select', 'uncategorized')"
    >
      未分类
    </button>
  </div>
</template>

<style scoped>
.category-nav {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 2px 0 12px;
  scrollbar-width: none;
  white-space: nowrap;
}

.category-nav::-webkit-scrollbar {
  display: none;
}

.category-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 0 0 auto;
  border: 1px solid var(--color-line);
  border-radius: 999px;
  background: var(--color-surface);
  color: var(--color-muted);
  padding: 7px 13px;
  cursor: pointer;
}

.category-pill.active {
  border-color: var(--color-brand);
  background: var(--color-brand);
  color: #fff;
}

.category-icon {
  font-size: calc(14px * var(--font-scale-body));
}
</style>