<script setup lang="ts">
import AvatarDisplay from '@/components/AvatarDisplay.vue';
import { usePreferencesStore } from '@/stores/preferences';
import { useRouter } from 'vue-router';

const props = defineProps<{ modelValue: string; placeholder?: string }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>();
const router = useRouter();
const preferences = usePreferencesStore();
</script>

<template>
  <header class="top-bar">
    <label class="compact-search"><span aria-hidden="true">⌕</span><input :value="props.modelValue" type="search" :placeholder="props.placeholder || '搜索'" @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)" /></label>
    <button type="button" class="small-avatar" aria-label="打开设置" @click="router.push({ name: 'settings' })"><AvatarDisplay :avatar="preferences.avatar" :size="38" /></button>
  </header>
</template>

<style scoped>
.top-bar { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.compact-search { display: flex; align-items: center; flex: 1; min-width: 0; height: 40px; gap: 7px; padding: 0 13px; border: 1px solid var(--glass-border); border-radius: 18px; background: var(--glass-bg-strong); backdrop-filter: blur(20px); box-shadow: var(--glass-shadow); }
.compact-search span { color: var(--color-muted); font-size: 21px; line-height: 1; }
.compact-search input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--color-ink); font-size: 13px; }
.small-avatar { width: 40px; height: 40px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; background: transparent; cursor: pointer; }
</style>