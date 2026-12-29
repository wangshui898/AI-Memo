<script setup lang="ts">
import { ref } from 'vue';
import { APP_ICON_OPTIONS } from '@/constants/appIcons';
import { iconBridge, type IconStyle } from '@/native/iconBridge';
import SettingInfo from '@/components/SettingInfo.vue';

const emit = defineEmits<{ (event: 'changed', style: IconStyle): void }>();
const active = ref<IconStyle>(iconBridge.getStyle());
const busy = ref(false);
const message = ref('');

async function choose(style: IconStyle) {
  if (busy.value) return;
  busy.value = true;
  message.value = '';
  try {
    await iconBridge.setIcon(style);
    active.value = style;
    emit('changed', style);
    message.value = '图标已切换，桌面图标可能稍后刷新。';
  } catch (cause) {
    message.value = cause instanceof Error ? cause.message : '图标切换失败。';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="app-icon-panel">
    <h3>APP 图标 <SettingInfo text="点击图标即可切换。切换后桌面图标可能稍有延迟，请稍后回到桌面查看。" /></h3>
    <div class="app-icon-grid">
      <button v-for="option in APP_ICON_OPTIONS" :key="option.style" type="button" class="app-icon-option" :class="{ active: active === option.style }" :disabled="busy" :aria-label="option.label" :aria-pressed="active === option.style" :title="option.label" @click="choose(option.style)">
        <span class="app-icon-image"><img :src="option.url" alt="" draggable="false" /></span>
        <span class="app-icon-name">{{ option.label }}</span>
        <span v-if="active === option.style" class="selected-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12 4 4 10-10" /></svg></span>
      </button>
    </div>
    <div v-if="message" class="icon-notice">{{ message }}</div>
  </section>
</template>

<style scoped>
.app-icon-panel { display: flex; flex-direction: column; gap: 13px; }
.app-icon-panel h3 { margin: 0; color: var(--color-ink); font-size: calc(15px * var(--font-scale-body)); }
.app-icon-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.app-icon-option { position: relative; display: flex; flex-direction: column; align-items: center; gap: 7px; min-width: 0; padding: 6px 5px 9px; border: 2px solid transparent; border-radius: 22px; background: var(--glass-bg); box-shadow: var(--glass-shadow); cursor: pointer; transition: transform .16s ease, border-color .16s ease, box-shadow .16s ease; }
.app-icon-option:active { transform: scale(.96); }
.app-icon-option.active { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(79, 110, 247, .12), var(--glass-shadow); }
.app-icon-option:disabled { cursor: wait; opacity: .7; }
.app-icon-image { display: block; width: 100%; aspect-ratio: 1; overflow: hidden; border-radius: 18px; background: rgba(255, 255, 255, .6); }
.app-icon-option img { display: block; width: 100%; height: 100%; object-fit: cover; }
.app-icon-name { display: block; max-width: 100%; overflow: hidden; color: var(--color-ink); font-size: calc(11.5px * var(--font-scale-control)); font-weight: 600; line-height: 1.3; text-align: center; text-overflow: ellipsis; white-space: nowrap; }
.selected-mark { position: absolute; right: -5px; top: -5px; display: grid; place-items: center; width: 25px; height: 25px; border: 2px solid var(--color-bg); border-radius: 50%; background: var(--accent); color: #fff; box-shadow: 0 4px 12px rgba(79, 110, 247, .3); }
.selected-mark svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.3; stroke-linecap: round; stroke-linejoin: round; }
.icon-note { margin: 0; color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); line-height: 1.55; }
.icon-notice { padding: 9px 11px; border-radius: 13px; background: rgba(219, 234, 254, .65); color: var(--accent); font-size: calc(12px * var(--font-scale-control)); }
[data-theme="dark"] .icon-notice { background: rgba(79, 110, 247, .15); }
</style>
