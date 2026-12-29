<script setup lang="ts">
import AvatarDisplay from '@/components/AvatarDisplay.vue';
import { usePreferencesStore } from '@/stores/preferences';
import { useRouter } from 'vue-router';

const props = defineProps<{ modelValue: string; placeholder?: string; compact?: boolean }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>();
const router = useRouter();
const preferences = usePreferencesStore();
</script>

<template>
  <header class="top-bar" :class="{ compact: props.compact }">
    <slot name="leading" />
    <label class="compact-search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" /><path d="m15.5 15.5 4.5 4.5" /></svg>
      <input :value="props.modelValue" type="search" :placeholder="props.placeholder || '搜索'" @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)" />
    </label>
    <button type="button" class="small-avatar" aria-label="打开设置" @click="router.push({ name: 'settings' })"><AvatarDisplay :avatar="preferences.avatar" :size="props.compact ? 34 : 38" /></button>
  </header>
</template>

<style scoped>
.top-bar { display: flex; flex: none; align-items: center; gap: 10px; margin-bottom: 14px; }
.top-bar.compact { gap: 8px; margin-bottom: 10px; }
.compact-search {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  min-height: 44px;
  height: auto;
  gap: 8px;
  padding: 7px 14px;
  border: 1px solid var(--glass-border);
  border-radius: 22px;
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow);
  color: var(--color-muted);
  backdrop-filter: blur(var(--glass-blur)) saturate(140%);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(140%);
  transition: box-shadow .18s ease, border-color .18s ease;
}
.compact-search:focus-within { border-color: rgba(79, 110, 247, .32); box-shadow: 0 0 0 3px rgba(79, 110, 247, .1), var(--glass-shadow); }
.compact-search svg { flex: none; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
.compact-search input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); }
.compact-search input::-webkit-search-cancel-button { display: none; }
.top-bar.compact .compact-search { min-height: 38px; height: auto; gap: 7px; padding: 5px 12px; border-radius: 19px; }
.top-bar.compact .compact-search svg { width: 16px; height: 16px; }
.top-bar.compact .compact-search input { font-size: calc(13px * var(--font-scale-control)); }
.small-avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  padding: 2px;
  border: 1px solid var(--glass-border);
  border-radius: 50%;
  background: var(--glass-bg);
  box-shadow: var(--glass-shadow);
  cursor: pointer;
  backdrop-filter: blur(var(--glass-blur)) saturate(140%);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(140%);
  transition: transform .16s ease;
}
.small-avatar:active { transform: scale(.94); }
.top-bar.compact .small-avatar { width: 38px; height: 38px; padding: 1px; }
</style>
