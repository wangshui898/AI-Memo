<script setup lang="ts">
import { computed } from 'vue';
import { formatDateTime } from '@/utils/format';
import type { AssistantActionCard, AssistantActionCardItem } from '@/types/assistantCards';

const props = withDefaults(defineProps<{
  card: AssistantActionCard;
  showFeedbackActions?: boolean;
  feedbackBusy?: boolean;
}>(), { showFeedbackActions: false, feedbackBusy: false });

const emit = defineEmits<{ (event: 'confirm'): void; (event: 'undo'): void }>();

const reverted = computed(() => props.card.action === 'update' && props.card.feedback === 'reverted');
const tone = computed(() => {
  if (reverted.value) return 'reverted';
  if (props.card.duplicate) return 'duplicate';
  return props.card.action;
});
const badgeLabel = computed(() => {
  if (reverted.value) return '已撤回';
  if (props.card.duplicate) return '已存在';
  if (props.card.action === 'create') return '新增';
  if (props.card.action === 'update') return '已修改';
  return '已删除';
});
const typeLabel = computed(() => {
  const targets = [...new Set(props.card.items.map((item) => item.targetType))];
  const target = targets.length === 1 ? (targets[0] === 'memo' ? '备忘录' : '便签') : '记录';
  return props.card.items.length > 1 ? `${target} · ${props.card.items.length} 条` : target;
});
const primaryTimeLabel = computed(() => {
  if (props.card.action === 'create') return '添加时间';
  if (props.card.action === 'update') return '修改时间';
  return '删除时间';
});

function reminderLabel(action: AssistantActionCard['action'], status: string | undefined): string {
  if (status === 'disabled') return action === 'update' ? '已关闭' : '未开启';
  return '未开启';
}

function reminderOffsetLabel(item: AssistantActionCardItem): string {
  if ((item.remindBeforeMinutes ?? 0) > 0) return `提前 ${item.remindBeforeMinutes} 分钟`;
  if ((item.remindAfterMinutes ?? 0) > 0) return `延后 ${item.remindAfterMinutes} 分钟`;
  return '到点提醒';
}
</script>

<template>
  <article class="assistant-action-card" :class="[`tone-${tone}`, { reverted }]" :aria-label="`${badgeLabel}${typeLabel}`">
    <header class="action-head">
      <span class="action-badge"><span class="action-dot" aria-hidden="true"></span>{{ badgeLabel }}</span>
      <span class="action-type">{{ typeLabel }}</span>
    </header>

    <div class="action-items">
      <section v-for="(item, index) in card.items" :key="`${item.targetType}-${index}`" class="action-item">
        <h3>{{ item.title }}</h3>
        <p v-if="item.content?.trim()" class="action-content">{{ item.content }}</p>
        <div v-if="item.changes?.length" class="action-changes">
          <span v-for="change in item.changes" :key="change">{{ change }}</span>
        </div>
        <dl class="action-meta">
          <div v-if="card.action !== 'create'"><dt>{{ primaryTimeLabel }}</dt><dd>{{ formatDateTime(card.occurredAt) }}</dd></div>
          <div v-if="(card.action === 'create' || card.action === 'update') && item.scheduledAt"><dt>计划时间</dt><dd>{{ formatDateTime(item.scheduledAt) }}</dd></div>
          <div v-if="item.reminderAt" class="reminder-time-row"><dt>提醒时间</dt><dd><span>{{ formatDateTime(item.reminderAt) }}</span><em v-if="card.action === 'create' || card.action === 'update'" class="reminder-offset">{{ reminderOffsetLabel(item) }}</em></dd></div>
          <div v-else-if="card.action === 'create' && item.reminderStatus"><dt>提醒</dt><dd>{{ reminderLabel(card.action, item.reminderStatus) }}</dd></div>
          <div v-else-if="card.action === 'update' && item.reminderStatus === 'disabled'"><dt>提醒</dt><dd>{{ reminderLabel(card.action, item.reminderStatus) }}</dd></div>
        </dl>
      </section>
    </div>

    <p v-if="card.notice" class="action-notice">{{ card.notice }}</p>

    <footer v-if="card.action === 'update' && card.feedback === 'pending' && showFeedbackActions" class="action-feedback">
      <button type="button" class="feedback-button confirm" :disabled="feedbackBusy" @click="emit('confirm')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7" /></svg>
        <span>确认</span>
      </button>
      <button type="button" class="feedback-button undo" :disabled="feedbackBusy" @click="emit('undo')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 8 4.5 12.5 9 17M5 12.5h8.2a5 5 0 0 1 5 5V19" /></svg>
        <span>撤销</span>
      </button>
    </footer>
    <footer v-else-if="card.action === 'update' && card.feedback === 'confirmed'" class="action-state confirmed">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7" /></svg>
      已确认本次修改
    </footer>
    <footer v-else-if="reverted" class="action-state reverted-state">已撤回本次修改，内容已恢复到修改前</footer>
  </article>
</template>

<style scoped>
.assistant-action-card {
  --tone: #0f9b82;
  --tone-surface: rgba(16, 155, 128, .12);
  --tone-border: rgba(16, 155, 128, .28);
  flex: 1;
  min-width: 0;
  max-width: 540px;
  padding: 12px 13px 11px;
  border: 1px solid var(--tone-border);
  border-left: 4px solid var(--tone);
  border-radius: 18px;
  background: linear-gradient(145deg, rgba(248, 251, 255, .985), rgba(237, 244, 255, .985));
  box-shadow: 0 9px 24px rgba(45, 64, 112, .11);
}
.assistant-action-card.tone-update {
  --tone: #d28a16;
  --tone-surface: rgba(245, 158, 11, .14);
  --tone-border: rgba(217, 145, 28, .32);
}
.assistant-action-card.tone-delete {
  --tone: #dc2626;
  --tone-surface: rgba(220, 38, 38, .11);
  --tone-border: rgba(220, 38, 38, .25);
}
.assistant-action-card.tone-duplicate {
  --tone: #64748b;
  --tone-surface: rgba(100, 116, 139, .12);
  --tone-border: rgba(100, 116, 139, .26);
}
.assistant-action-card.tone-reverted {
  --tone: #64748b;
  --tone-surface: rgba(100, 116, 139, .12);
  --tone-border: rgba(100, 116, 139, .24);
}
.action-head { display: flex; align-items: center; gap: 7px; margin-bottom: 9px; }
.action-badge { display: inline-flex; align-items: center; gap: 5px; min-height: 23px; padding: 0 9px; border: 1px solid var(--tone-border); border-radius: 999px; background: var(--tone-surface); color: var(--tone); font-size: 11px; font-weight: 750; line-height: 1; white-space: nowrap; }
.action-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.action-type { color: var(--color-muted); font-size: 11px; font-weight: 650; }
.action-items { display: flex; flex-direction: column; gap: 9px; }
.action-item + .action-item { padding-top: 9px; border-top: 1px solid var(--separator); }
.action-item h3 { margin: 0; color: #111827; font-size: 15px; font-weight: 750; line-height: 1.4; overflow-wrap: anywhere; }
.action-content { margin: 4px 0 0; color: var(--color-ink); font-size: 13px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; opacity: .82; }
.action-changes { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; padding: 7px 9px; border: 1px solid rgba(217, 145, 28, .2); border-radius: 11px; background: rgba(245, 158, 11, .09); color: #8a5a0a; font-size: 11.5px; line-height: 1.45; }
.action-changes span { position: relative; padding-left: 10px; overflow-wrap: anywhere; }
.action-changes span::before { position: absolute; top: .55em; left: 1px; width: 4px; height: 4px; border-radius: 50%; background: #d28a16; content: ""; }
.action-meta { display: flex; flex-direction: column; gap: 4px; margin: 8px 0 0; padding-top: 7px; border-top: 1px solid var(--separator); }
.action-meta > div { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.action-meta dt { flex: none; color: var(--color-muted); font-size: 10.5px; }
.action-meta dd { margin: 0; color: var(--color-ink); font-size: 11px; font-weight: 600; text-align: right; overflow-wrap: anywhere; }
.reminder-time-row dd { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px; }
.reminder-offset { padding: 2px 6px; border-radius: 999px; background: rgba(245, 158, 11, .13); color: #9a5b08; font-size: 9.5px; font-style: normal; font-weight: 700; white-space: nowrap; }
.action-notice { margin: 8px 0 0; padding: 6px 8px; border-radius: 9px; background: rgba(245, 158, 11, .1); color: #9a5b08; font-size: 10.5px; line-height: 1.45; }
.action-feedback { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--separator); }
.feedback-button { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 34px; padding: 0 12px; border-radius: 999px; font: inherit; font-size: 12px; font-weight: 700; line-height: 1; cursor: pointer; transition: transform .15s ease, filter .15s ease, opacity .15s ease; }
.feedback-button svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.feedback-button:active:not(:disabled) { transform: scale(.95); }
.feedback-button:disabled { opacity: .5; cursor: wait; }
.feedback-button.confirm { border: 1px solid rgba(15, 155, 130, .45); background: #0f9b82; color: #fff; box-shadow: 0 5px 13px rgba(15, 155, 130, .2); }
.feedback-button.undo { border: 1px solid rgba(210, 138, 22, .42); background: rgba(245, 158, 11, .17); color: #9a5b08; }
.action-state { display: flex; align-items: center; gap: 5px; margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--separator); font-size: 11px; font-weight: 650; }
.action-state svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.action-state.confirmed { color: #0f9b82; }
.action-state.reverted-state { color: var(--color-muted); }
.assistant-action-card.reverted .action-items { opacity: .72; }
[data-theme="dark"] .assistant-action-card { background: linear-gradient(145deg, rgba(18, 28, 48, .985), rgba(22, 31, 52, .985)); box-shadow: 0 9px 24px rgba(0, 0, 0, .24); }
[data-theme="dark"] .action-item h3 { color: #f3f6ff; }
[data-theme="dark"] .assistant-action-card.tone-update { --tone: #fbbf24; }
[data-theme="dark"] .assistant-action-card.tone-delete { --tone: #f87171; --tone-surface: rgba(248, 113, 113, .14); --tone-border: rgba(248, 113, 113, .3); }
[data-theme="dark"] .assistant-action-card.tone-duplicate, [data-theme="dark"] .assistant-action-card.tone-reverted { --tone: #cbd5e1; }
[data-theme="dark"] .action-changes { border-color: rgba(251, 191, 36, .18); background: rgba(245, 158, 11, .1); color: #f5cc7a; }
[data-theme="dark"] .action-notice { color: #f5cc7a; }
[data-theme="dark"] .reminder-offset { color: #fbbf24; }
[data-theme="dark"] .feedback-button.undo { border-color: rgba(251, 191, 36, .32); color: #fbbf24; }
[data-theme="dark"] .action-state.confirmed { color: #6fd8c4; }
</style>
