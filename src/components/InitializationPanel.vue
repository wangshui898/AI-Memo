<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { getServiceRegistry } from '@/services/runtime';
import SettingInfo from '@/components/SettingInfo.vue';

type InitializationScope = 'config' | 'data';

const emit = defineEmits<{ (event: 'initialized', scope: InitializationScope): void }>();
const armedScope = ref<InitializationScope | null>(null);
const remainingSeconds = ref(0);
const busyScope = ref<InitializationScope | null>(null);
const feedback = ref<{ tone: 'ok' | 'error'; title: string; details: string[] } | null>(null);
let countdownTimer: ReturnType<typeof setInterval> | null = null;
let feedbackTimer: ReturnType<typeof setTimeout> | null = null;

function clearCountdown() {
  if (countdownTimer !== null) clearInterval(countdownTimer);
  countdownTimer = null;
}

function clearFeedbackTimer() {
  if (feedbackTimer !== null) clearTimeout(feedbackTimer);
  feedbackTimer = null;
}

function cancelArmed() {
  clearCountdown();
  armedScope.value = null;
  remainingSeconds.value = 0;
}

function arm(scope: InitializationScope) {
  if (busyScope.value) return;
  clearCountdown();
  clearFeedbackTimer();
  feedback.value = null;
  armedScope.value = scope;
  remainingSeconds.value = 5;
  countdownTimer = setInterval(() => {
    remainingSeconds.value = Math.max(0, remainingSeconds.value - 1);
    if (remainingSeconds.value === 0) clearCountdown();
  }, 1000);
}

function dismissFeedback() {
  clearFeedbackTimer();
  feedback.value = null;
}

async function confirmInitialization(scope: InitializationScope) {
  if (remainingSeconds.value > 0 || busyScope.value) return;
  clearCountdown();
  armedScope.value = null;
  busyScope.value = scope;
  clearFeedbackTimer();
  feedback.value = null;
  try {
    const service = getServiceRegistry().initialization;
    if (scope === 'config') await service.initializeConfig();
    else await service.initializeData();
    emit('initialized', scope);
    feedback.value = scope === 'config'
      ? {
          tone: 'ok',
          title: '配置初始化完成',
          details: ['外观、APP 图标、模型与智能体、闹钟、备份和 WebDAV 配置已恢复默认。', '备忘录、便签、分类与对话数据均已保留。'],
        }
      : {
          tone: 'ok',
          title: '数据初始化完成',
          details: ['备忘录、便签、分类、提醒与 AI 历史已清空。', '配置、模型密钥、APP 图标与备份文件均已保留。'],
        };
    feedbackTimer = setTimeout(() => { feedback.value = null; feedbackTimer = null; }, 6000);
  } catch (cause) {
    feedback.value = {
      tone: 'error',
      title: scope === 'config' ? '配置初始化失败' : '数据初始化失败',
      details: [cause instanceof Error ? cause.message : '初始化失败，请稍后重试。'],
    };
  } finally {
    busyScope.value = null;
  }
}

onBeforeUnmount(() => {
  clearCountdown();
  clearFeedbackTimer();
});
</script>

<template>
  <section class="initialization-center" aria-labelledby="initialization-title">
    <header class="initialization-heading">
      <span class="heading-icon" aria-hidden="true">↺</span>
      <div class="initialization-title-line"><h3 id="initialization-title">重置与初始化</h3><SettingInfo text="所有初始化操作都需等待 5 秒倒计时，再手动点击确认；执行后无法撤销。" /></div>
    </header>

    <div class="initialization-cards">
      <article class="initialization-card glass-surface config">
        <div class="card-head"><span aria-hidden="true">⚙️</span><div class="card-title-line"><strong>配置初始化</strong><SettingInfo text="恢复默认外观、APP 图标、模型与智能体、闹钟、语音、备份及 WebDAV 配置，并清除已保存的 API Key。备忘录、便签、分类和对话数据会保留。" /></div></div>
        <div v-if="armedScope === 'config'" class="countdown-box" role="alert" aria-live="polite">
          <strong>{{ remainingSeconds > 0 ? `请等待 ${remainingSeconds} 秒` : '倒计时结束，请确认' }}</strong>
          <p>{{ remainingSeconds > 0 ? '倒计时结束后可确认。' : '确认后立即恢复默认配置，无法撤销。' }}</p>
          <div class="confirm-actions">
            <button type="button" class="cancel-button" :disabled="busyScope === 'config'" @click="cancelArmed">取消</button>
            <button type="button" class="danger-button" :disabled="remainingSeconds > 0 || busyScope !== null" @click="confirmInitialization('config')">{{ remainingSeconds > 0 ? `${remainingSeconds} 秒后可确认` : '确认配置初始化' }}</button>
          </div>
        </div>
        <button v-else type="button" class="trigger-button config-trigger" :disabled="busyScope !== null" @click="arm('config')">{{ busyScope === 'config' ? '正在初始化配置…' : '配置初始化' }}</button>
      </article>

      <article class="initialization-card glass-surface data">
        <div class="card-head"><span aria-hidden="true">🧹</span><div class="card-title-line"><strong>数据初始化</strong><SettingInfo text="取消全部系统闹钟并清空备忘录、便签、分类、提醒记录、AI 对话与操作日志。外观、APP 图标、模型密钥、WebDAV 与备份配置会保留。" /></div></div>
        <div v-if="armedScope === 'data'" class="countdown-box" role="alert" aria-live="polite">
          <strong>{{ remainingSeconds > 0 ? `请等待 ${remainingSeconds} 秒` : '倒计时结束，请确认' }}</strong>
          <p>{{ remainingSeconds > 0 ? '倒计时结束后可确认。' : '确认后立即清空业务数据，无法撤销。' }}</p>
          <div class="confirm-actions">
            <button type="button" class="cancel-button" :disabled="busyScope === 'data'" @click="cancelArmed">取消</button>
            <button type="button" class="danger-button" :disabled="remainingSeconds > 0 || busyScope !== null" @click="confirmInitialization('data')">{{ remainingSeconds > 0 ? `${remainingSeconds} 秒后可确认` : '确认数据初始化' }}</button>
          </div>
        </div>
        <button v-else type="button" class="trigger-button data-trigger" :disabled="busyScope !== null" @click="arm('data')">{{ busyScope === 'data' ? '正在初始化数据…' : '数据初始化' }}</button>
      </article>
    </div>

    <div v-if="feedback" class="reset-feedback" :class="feedback.tone" role="status">
      <span><strong>{{ feedback.title }}</strong><small v-for="line in feedback.details" :key="line">{{ line }}</small></span>
      <button type="button" aria-label="关闭初始化提示" @click="dismissFeedback">×</button>
    </div>
  </section>
</template>

<style scoped>
.initialization-center { display: flex; flex-direction: column; gap: 10px; margin-top: 6px; }
.initialization-heading { display: flex; align-items: center; gap: 10px; padding: 4px 3px 0; }
.heading-icon { display: grid; place-items: center; flex: none; width: 34px; min-height: 34px; height: auto; border-radius: 12px; background: rgba(224, 98, 107, .12); color: var(--danger); font-size: calc(21px * var(--font-scale-title)); font-weight: 700; }
.initialization-heading h3 { margin: 0; color: var(--color-ink); font-size: calc(14px * var(--font-scale-body)); }
.initialization-title-line, .card-title-line { display: flex; align-items: center; gap: 6px; }
.initialization-heading p { margin: 2px 0 0; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.45; }
.initialization-cards { display: flex; flex-direction: column; gap: 10px; }
.initialization-card { padding: 13px; border-radius: 20px; }
.initialization-card > .trigger-button, .initialization-card > .countdown-box { margin-top: 11px; }
.card-head { display: flex; align-items: flex-start; gap: 9px; }
.card-head > span { display: grid; place-items: center; flex: none; width: 31px; min-height: 31px; height: auto; border-radius: 11px; font-size: calc(16px * var(--font-scale-heading)); }
.initialization-card.config .card-head > span { background: rgba(217, 119, 6, .12); }
.initialization-card.data .card-head > span { background: rgba(220, 38, 38, .1); }
.card-head > div { min-width: 0; }
.card-head strong { color: var(--color-ink); font-size: calc(13.5px * var(--font-scale-control)); }
.card-head p { margin: 3px 0 0; color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); line-height: 1.55; }
.keep-note { margin: 9px 0 11px 40px; color: #0f8b74; font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.45; }
.trigger-button, .danger-button, .cancel-button { min-height: 38px; border-radius: 13px; padding: 0 13px; font-size: calc(12px * var(--font-scale-control)); font-weight: 650; cursor: pointer; transition: transform .15s ease, opacity .15s ease, background .15s ease; }
.trigger-button { width: 100%; border: 1px solid rgba(224, 98, 107, .26); background: var(--danger-surface); color: var(--danger-ink); }
.trigger-button:active:not(:disabled), .danger-button:active:not(:disabled), .cancel-button:active:not(:disabled) { transform: scale(.975); }
.trigger-button:disabled, .danger-button:disabled, .cancel-button:disabled { opacity: .46; cursor: default; }
.countdown-box { display: flex; flex-direction: column; gap: 5px; padding: 10px; border: 1px solid rgba(224, 98, 107, .24); border-radius: 14px; background: rgba(255, 238, 240, .58); }
.countdown-box > strong { color: var(--danger-ink); font-size: calc(12px * var(--font-scale-control)); }
.countdown-box > p { margin: 0; color: var(--color-muted); font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.45; }
.confirm-actions { display: grid; grid-template-columns: .8fr 1.2fr; gap: 7px; margin-top: 4px; }
.cancel-button { border: 1px solid var(--glass-border); background: var(--control-bg); color: var(--color-ink); }
.danger-button { border: 1px solid transparent; background: #d6424f; color: #fff; }
.reset-feedback { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 10px 11px; border-radius: 15px; background: rgba(16, 155, 128, .1); color: #0f8b74; }
.reset-feedback.error { background: var(--danger-surface); color: var(--danger-ink); }
.reset-feedback > span { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
.reset-feedback strong { font-size: calc(12px * var(--font-scale-control)); }
.reset-feedback small { font-size: calc(10.5px * var(--font-scale-caption)); line-height: 1.45; }
.reset-feedback button { display: grid; place-items: center; flex: none; width: 24px; min-height: 24px; height: auto; padding: 0; border: 0; border-radius: 8px; background: transparent; color: currentColor; font-size: calc(18px * var(--font-scale-heading)); cursor: pointer; }
[data-theme="dark"] .keep-note { color: #6ee7c8; }
[data-theme="dark"] .countdown-box { background: rgba(224, 98, 107, .12); }
[data-theme="dark"] .reset-feedback { background: rgba(16, 155, 128, .15); color: #7de4cf; }
[data-theme="dark"] .reset-feedback.error { background: var(--danger-surface); color: var(--danger-ink); }
@media (prefers-reduced-motion: reduce) { .trigger-button, .danger-button, .cancel-button { transition: none; } }
</style>
