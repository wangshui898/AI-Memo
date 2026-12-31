<script setup lang="ts">
import { computed } from 'vue';
import type { AssistantCandidateCard, AssistantCandidateVerb } from '@/types/assistantCards';

const props = withDefaults(defineProps<{
  card: AssistantCandidateCard;
  busy?: boolean;
}>(), { busy: false });

const emit = defineEmits<{ (event: 'select', indexes: number[]): void }>();

const verbLabels: Record<AssistantCandidateVerb, string> = {
  delete: '取消',
  update: '修改',
  restore: '恢复',
};
const allLabels: Record<AssistantCandidateVerb, string> = {
  delete: '全部取消',
  update: '全部修改',
  restore: '全部恢复',
};
const verbLabel = computed(() => verbLabels[props.card.verb]);
const allLabel = computed(() => allLabels[props.card.verb]);
const timeFormatter = new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

function formatScheduledAt(timestamp: number | null | undefined): string {
  if (!timestamp) return '';
  return timeFormatter.format(new Date(timestamp)).replace(/\//g, '-');
}

function select(index: number) {
  if (props.busy || props.card.resolved) return;
  emit('select', [index]);
}

function selectAll() {
  if (props.busy || props.card.resolved) return;
  emit('select', props.card.options.map((option) => option.index));
}
</script>

<template>
  <article class="assistant-candidate-card" :class="`tone-${card.verb}`" :aria-label="`候选列表 · 选择要${verbLabel}的记录`">
    <header class="candidate-head">
      <span class="candidate-badge"><span class="candidate-dot" aria-hidden="true"></span>选择要{{ verbLabel }}的记录</span>
      <span class="candidate-count">{{ card.options.length }} 条候选</span>
    </header>

    <ul class="candidate-list">
      <li v-for="option in card.options" :key="option.index">
        <span class="candidate-index">{{ option.index }}</span>
        <span class="candidate-name">
          <strong>{{ option.title }}</strong>
          <small v-if="option.type === 'note'">便签</small>
          <small v-else-if="option.scheduledAt">计划 {{ formatScheduledAt(option.scheduledAt) }}</small>
        </span>
        <span v-if="option.deleted" class="candidate-deleted">已删除</span>
      </li>
    </ul>

    <footer v-if="!card.resolved" class="candidate-actions">
      <button
        v-for="option in card.options"
        :key="option.index"
        type="button"
        class="candidate-button"
        :disabled="busy"
        :aria-label="`${verbLabel}第 ${option.index} 条：${option.title}`"
        @click="select(option.index)"
      >{{ option.index }}</button>
      <button type="button" class="candidate-button all" :disabled="busy" @click="selectAll">{{ allLabel }}</button>
    </footer>
    <footer v-else class="candidate-state">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7" /></svg>
      已选择
      <span v-if="card.selection" class="candidate-selection">{{ card.selection }}</span>
    </footer>
  </article>
</template>

<style scoped>
.assistant-candidate-card {
  --tone: #4f6ef2;
  --tone-surface: rgba(79, 110, 247, .11);
  --tone-border: rgba(79, 110, 247, .3);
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
.assistant-candidate-card.tone-delete {
  --tone: #dc2626;
  --tone-surface: rgba(220, 38, 38, .11);
  --tone-border: rgba(220, 38, 38, .26);
}
.assistant-candidate-card.tone-restore {
  --tone: #0f9b82;
  --tone-surface: rgba(16, 155, 130, .12);
  --tone-border: rgba(16, 155, 130, .3);
}
.candidate-head { display: flex; align-items: center; justify-content: space-between; gap: 7px; margin-bottom: 9px; }
.candidate-badge { display: inline-flex; align-items: center; gap: 5px; min-height: 23px; padding: 0 9px; border: 1px solid var(--tone-border); border-radius: 999px; background: var(--tone-surface); color: var(--tone); font-size: calc(11px * var(--font-scale-caption)); font-weight: 750; line-height: 1; white-space: nowrap; }
.candidate-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.candidate-count { color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); font-weight: 650; white-space: nowrap; }
.candidate-list { display: flex; flex-direction: column; gap: 7px; margin: 0; padding: 0; list-style: none; }
.candidate-list li { display: flex; align-items: center; gap: 8px; min-height: 30px; }
.candidate-index { display: grid; place-items: center; flex: none; width: 22px; min-height: 22px; height: auto; border: 1px solid var(--tone-border); border-radius: 8px; background: var(--tone-surface); color: var(--tone); font-size: calc(11px * var(--font-scale-caption)); font-weight: 750; }
.candidate-name { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 1px; }
.candidate-name strong { overflow: hidden; color: var(--color-ink); font-size: calc(13.5px * var(--font-scale-body)); font-weight: 650; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.candidate-name small { color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); line-height: 1.25; }
.candidate-deleted { flex: none; padding: 2px 7px; border-radius: 999px; background: rgba(100, 116, 139, .13); color: var(--color-muted); font-size: calc(9.5px * var(--font-scale-caption)); font-weight: 700; white-space: nowrap; }
.candidate-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--separator); }
.candidate-button { display: inline-flex; align-items: center; justify-content: center; min-width: 40px; min-height: 34px; padding: 0 11px; border: 1px solid var(--tone-border); border-radius: 999px; background: var(--tone-surface); color: var(--tone); font: inherit; font-size: calc(12.5px * var(--font-scale-control)); font-weight: 750; line-height: 1; cursor: pointer; transition: transform .15s ease, opacity .15s ease; }
.candidate-button:active:not(:disabled) { transform: scale(.94); }
.candidate-button:disabled { opacity: .5; cursor: wait; }
.candidate-button.all { min-width: 0; padding: 0 14px; }
.candidate-state { display: flex; align-items: center; gap: 5px; margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--separator); color: var(--color-muted); font-size: calc(11px * var(--font-scale-caption)); font-weight: 650; }
.candidate-state svg { width: 14px; height: 14px; fill: none; stroke: var(--tone); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.candidate-selection { padding: 2px 8px; border: 1px solid var(--tone-border); border-radius: 999px; background: var(--tone-surface); color: var(--tone); font-size: calc(10px * var(--font-scale-caption)); font-weight: 750; white-space: nowrap; }
[data-theme="dark"] .assistant-candidate-card { background: linear-gradient(145deg, rgba(18, 28, 48, .985), rgba(22, 31, 52, .985)); box-shadow: 0 9px 24px rgba(0, 0, 0, .24); }
[data-theme="dark"] .assistant-candidate-card.tone-delete { --tone: #f87171; --tone-surface: rgba(248, 113, 113, .14); --tone-border: rgba(248, 113, 113, .3); }
[data-theme="dark"] .assistant-candidate-card.tone-restore { --tone: #6fd8c4; --tone-surface: rgba(111, 216, 196, .13); --tone-border: rgba(111, 216, 196, .3); }
[data-theme="dark"] .candidate-name strong { color: #f3f6ff; }
</style>
