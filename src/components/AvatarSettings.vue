<script setup lang="ts">
import { ref } from 'vue';
import { SYSTEM_AVATARS, isImageAvatar } from '@/constants/avatars';
import { usePreferencesStore } from '@/stores/preferences';

const preferences = usePreferencesStore();
const input = ref<HTMLInputElement | null>(null);
const message = ref('');

function choosePreset(id: string) {
  preferences.setAvatar(id);
  message.value = '头像已更新。';
}

async function chooseImage(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    const dataUrl = await resizeImage(file, 256);
    preferences.setAvatar(dataUrl);
    message.value = '相册头像已更新。';
  } catch (cause) {
    message.value = cause instanceof Error ? cause.message : '头像更新失败。';
  }
}

function resizeImage(file: File, size: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('无法处理图片。'));
      const side = Math.min(image.width, image.height);
      ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败。')); };
    image.src = url;
  });
}
</script>

<template>
  <section class="avatar-settings">
    <input ref="input" type="file" accept="image/*" hidden @change="chooseImage" />
    <button type="button" class="upload-row" @click="input?.click()"><span>🖼️</span><span>从相册选择头像</span><span>›</span></button>
    <div v-if="message" class="avatar-message">{{ message }}</div>
    <div class="avatar-grid">
      <button v-for="item in SYSTEM_AVATARS" :key="item.id" type="button" class="avatar-option" :class="{ active: preferences.avatar === item.id }" :style="{ background: `linear-gradient(135deg, ${item.from}, ${item.to})` }" @click="choosePreset(item.id)">{{ item.emoji }}</button>
      <button v-if="isImageAvatar(preferences.avatar)" type="button" class="avatar-option current active"><img :src="preferences.avatar" alt="当前头像" /></button>
    </div>
  </section>
</template>

<style scoped>
.avatar-settings { display: flex; flex-direction: column; gap: 12px; }
.upload-row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 12px 4px; border: 0; border-bottom: 1px solid var(--color-line); background: transparent; color: var(--color-ink); font-size: 15px; text-align: left; cursor: pointer; }
.upload-row span:nth-child(2) { flex: 1; }
.avatar-message { color: var(--accent); font-size: 12px; }
.avatar-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; padding: 4px 0 8px; }
.avatar-option { display: grid; place-items: center; aspect-ratio: 1; border: 2px solid transparent; border-radius: 50%; font-size: 27px; cursor: pointer; box-shadow: 0 4px 12px rgba(60,80,120,.12); }
.avatar-option.active { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(79,140,255,.18); }
.avatar-option img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
</style>