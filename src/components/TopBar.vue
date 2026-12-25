<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { usePreferencesStore } from '@/stores/preferences';
import { getAvatarPreset, isImageAvatar } from '@/constants/avatars';

const props = defineProps<{ modelValue: string; placeholder?: string }>();
const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>();
const router = useRouter();
const preferences = usePreferencesStore();
const preset = computed(() => getAvatarPreset(preferences.avatar));
const image = computed(() => isImageAvatar(preferences.avatar));
</script>

<template>
  <header class="top-bar">
    <label class="compact-search">
      <span aria-hidden="true">⌕</span>
      <input :value="props.modelValue" type="search" :placeholder="props.placeholder || '搜索'" @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)" />
    </label>
    <button type="button" class="small-avatar" aria-label="打开设置" @click="router.push({ name: 'settings' })">
      <img v-if="image" :src="preferences.avatar" alt="头像" />
      <span v-else-if="preset" :style="{ background: `linear-gradient(135deg, ${preset.from}, ${preset.to})` }">{{ preset.emoji }}</span>
      <span v-else>👤</span>
    </button>
  </header>
</template>

<style scoped>
.top-bar { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.compact-search { display: flex; align-items: center; flex: 1; min-width: 0; height: 40px; gap: 7px; padding: 0 13px; border: 1px solid var(--glass-border); border-radius: 18px; background: var(--glass-bg-strong); backdrop-filter: blur(20px); box-shadow: var(--glass-shadow); }
.compact-search span { color: var(--color-muted); font-size: 21px; line-height: 1; }
.compact-search input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--color-ink); font-size: 13px; }
.small-avatar { display: grid; place-items: center; flex: 0 0 auto; width: 40px; height: 40px; padding: 0; overflow: hidden; border: 2px solid rgba(255,255,255,.85); border-radius: 50%; background: linear-gradient(135deg, #dbeafe, #ede9fe); font-size: 20px; cursor: pointer; box-shadow: 0 6px 16px rgba(70,90,140,.16); }
.small-avatar img { width: 100%; height: 100%; object-fit: cover; }
.small-avatar span { display: grid; place-items: center; width: 100%; height: 100%; }
</style>