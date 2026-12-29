<script setup lang="ts">
import { ref } from 'vue';
import AvatarDisplay from '@/components/AvatarDisplay.vue';
import { DEFAULT_AVATAR, SYSTEM_AVATARS } from '@/constants/avatars';
import { usePreferencesStore } from '@/stores/preferences';
import SettingInfo from '@/components/SettingInfo.vue';

const preferences = usePreferencesStore();
const input = ref<HTMLInputElement | null>(null);
const message = ref('');
const alternatives = SYSTEM_AVATARS.filter((item) => !item.default);

function choosePreset(id: string) {
  preferences.setAvatar(id);
  message.value = '';
}

function useDefault() {
  preferences.setAvatar(DEFAULT_AVATAR);
  message.value = '';
}

async function chooseImage(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    preferences.setAvatar(await resizeImage(file, 256));
    message.value = '头像已更新。';
  } catch (cause) { message.value = cause instanceof Error ? cause.message : '头像更新失败。'; }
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
    <div class="avatar-card">
      <div class="avatar-title-line"><h3>当前头像</h3><SettingInfo text="从相册选择图片后会自动裁剪为方形，并立即更新首页头像；也可以使用默认头像或下方备选头像。" /></div>
      <AvatarDisplay :avatar="preferences.avatar" :size="108" />
      <div class="avatar-buttons">
        <button type="button" class="primary" @click="input?.click()">从相册选择</button>
        <button type="button" class="secondary" @click="useDefault">使用默认头像</button>
      </div>
      <div v-if="message" class="avatar-message">{{ message }}</div>
    </div>
    <h3>备选头像</h3>
    <div class="avatar-grid">
      <button v-for="item in alternatives" :key="item.id" type="button" class="avatar-option" :class="{ active: preferences.avatar === item.id }" @click="choosePreset(item.id)">
        <AvatarDisplay :avatar="item.id" :size="56" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.avatar-settings { display: flex; flex-direction: column; gap: 14px; }
.avatar-card { display: flex; flex-direction: column; align-items: center; padding: 24px 18px 20px; border: 1px solid rgba(255,255,255,.8); border-radius: 28px; background: rgba(255,255,255,.5); box-shadow: 0 12px 32px rgba(75,98,140,.12); backdrop-filter: blur(24px); }
.avatar-title-line { display: flex; align-items: center; gap: 6px; margin-bottom: 15px; }
.avatar-title-line h3 { margin: 0; }
.avatar-buttons { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; width: 100%; margin-top: 16px; }
.avatar-buttons button { border: 0; border-radius: 16px; padding: 13px 10px; font-size: calc(15px * var(--font-scale-body)); font-weight: 600; cursor: pointer; }
.avatar-buttons .primary { background: #5277f5; color: #fff; box-shadow: 0 8px 20px rgba(82,119,245,.24); }
.avatar-buttons .secondary { background: rgba(190,201,220,.42); color: #20283a; }
.avatar-message { margin-top: 10px; color: var(--accent); font-size: calc(12px * var(--font-scale-control)); }
h3 { margin: 4px 0 0; color: var(--color-ink); font-size: calc(15px * var(--font-scale-body)); }
.avatar-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 13px; justify-items: center; padding-bottom: 8px; }
.avatar-option { display: grid; place-items: center; padding: 4px; border: 2px solid transparent; border-radius: 50%; background: transparent; cursor: pointer; }
.avatar-option.active { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(79,140,255,.16); }
</style>
