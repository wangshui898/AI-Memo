<script setup lang="ts">
import { ref } from 'vue';
import { usePreferencesStore } from '@/stores/preferences';

const preferences = usePreferencesStore();
const step = ref(0);

const steps = [
  { title: '欢迎使用 AI 备忘录', text: '本地优先，备忘录、分类和提醒都保存在设备上。' },
  { title: '配置模型', text: '在“设置 → 模型”里添加 OpenAI 兼容模型和 API Key，即可使用 AI 助手。' },
  { title: '通知与提醒', text: '在“设置 → 闹钟”里检查通知、精确闹钟和电池优化权限。' },
];

function next() {
  if (step.value >= steps.length - 1) {
    preferences.markOnboardingDone();
  } else {
    step.value += 1;
  }
}
</script>

<template>
  <div class="onboarding-mask">
    <div class="onboarding-card">
      <div class="step-dots">
        <span v-for="(_, index) in steps" :key="index" :class="{ active: index === step }"></span>
      </div>
      <h2>{{ steps[step]?.title }}</h2>
      <p>{{ steps[step]?.text }}</p>
      <div class="actions">
        <button type="button" class="button button-secondary" @click="preferences.markOnboardingDone()">跳过</button>
        <button type="button" class="button button-primary" @click="next">{{ step === steps.length - 1 ? '开始使用' : '下一步' }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.onboarding-mask { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 20px; background: rgb(16 24 40 / 55%); }
.onboarding-card { width: min(100%, 380px); padding: 24px; border-radius: 18px; background: #fff; text-align: center; }
.step-dots { display: flex; justify-content: center; gap: 7px; margin-bottom: 16px; }
.step-dots span { width: 8px; height: 8px; border-radius: 50%; background: var(--color-line); }
.step-dots span.active { width: 20px; border-radius: 999px; background: var(--color-brand); }
h2 { margin: 0 0 8px; color: var(--color-navy); }
p { margin: 0 0 20px; color: var(--color-muted); line-height: 1.7; }
.actions { display: flex; justify-content: flex-end; gap: 9px; }
.button { border: 1px solid transparent; border-radius: 9px; padding: 9px 14px; cursor: pointer; }
.button-primary { background: var(--color-brand); color: #fff; }
.button-secondary { border-color: var(--color-line); background: #fff; color: var(--color-ink); }
</style>