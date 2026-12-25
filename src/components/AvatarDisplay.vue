<script setup lang="ts">
import { computed } from 'vue';
import { getAvatarPreset, isImageAvatar } from '@/constants/avatars';

const props = withDefaults(defineProps<{ avatar?: string | null; size?: number }>(), { avatar: null, size: 40 });
const image = computed(() => isImageAvatar(props.avatar));
const preset = computed(() => getAvatarPreset(props.avatar));
const isDefault = computed(() => preset.value?.default === true);
const emojiStyle = computed(() => ({
  background: `linear-gradient(135deg, ${preset.value?.from ?? '#dbeafe'}, ${preset.value?.to ?? '#ede9fe'})`,
  fontSize: `${props.size * 0.52}px`,
}));
</script>

<template>
  <span class="avatar-display" :style="{ width: `${props.size}px`, height: `${props.size}px` }">
    <img v-if="image" :src="props.avatar ?? ''" alt="头像" />
    <span v-else-if="isDefault" class="default-person"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="17" r="7" /><path d="M10 39c1.5-8 6.6-12 14-12s12.5 4 14 12" /></svg></span>
    <span v-else class="emoji-avatar" :style="emojiStyle">{{ preset?.emoji ?? '👤' }}</span>
  </span>
</template>

<style scoped>
.avatar-display { display: inline-grid; place-items: center; flex: 0 0 auto; overflow: hidden; border-radius: 50%; background: #e3e8f0; box-shadow: 0 4px 12px rgba(63,82,120,.14); }
.avatar-display img { width: 100%; height: 100%; object-fit: cover; }
.default-person { display: grid; place-items: center; width: 100%; height: 100%; background: linear-gradient(145deg, #e8ebf2, #dce2ec); }
.default-person svg { width: 72%; height: 72%; fill: none; stroke: #3f6df6; stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
.emoji-avatar { display: grid; place-items: center; width: 100%; height: 100%; line-height: 1; }
</style>