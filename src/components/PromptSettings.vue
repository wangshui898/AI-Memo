<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import PromptEditor from './PromptEditor.vue';
import { getServiceRegistry } from '@/services/runtime';
import { setBackHandler } from '@/utils/backHandler';
import type { AiAgent } from '@/types/models';

const agents = ref<AiAgent[]>([]);
const selected = ref<AiAgent | null>(null);
const loading = ref(true);

async function load() {
  loading.value = true;
  try { agents.value = await getServiceRegistry().agents.list(); }
  finally { loading.value = false; }
}

let disposeBack: (() => void) | null = null;
onMounted(() => {
  disposeBack = setBackHandler(() => { if (selected.value) { selected.value = null; return true; } return false; });
  void load();
});
onBeforeUnmount(() => disposeBack?.());
</script>

<template>
  <section class="prompt-settings">
    <div v-if="selected" class="detail-view">
      <button type="button" class="back-link" @click="selected = null">‹ 返回智能体列表</button>
      <PromptEditor :agent="selected" @close="selected = null" />
    </div>
    <template v-else>
      <p class="hint">每个智能体都有预制提示词，可自行修改、保存版本和恢复默认。</p>
      <div v-if="loading" class="empty">正在加载…</div>
      <div v-else class="prompt-list">
        <button v-for="agent in agents" :key="agent.id" type="button" class="prompt-row" @click="selected = agent">
          <span class="icon">{{ agent.icon }}</span>
          <span class="text"><strong>{{ agent.name }}</strong><small>{{ agent.description || '暂无描述' }}</small></span>
          <span class="chevron">›</span>
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.hint { margin: 0 0 12px; color: var(--color-muted); font-size: 12px; line-height: 1.6; }
.prompt-list { display: flex; flex-direction: column; gap: 9px; }
.prompt-row { display: flex; align-items: center; gap: 11px; width: 100%; padding: 12px; border: 1px solid var(--glass-border); border-radius: 18px; background: rgba(255,255,255,.4); color: inherit; text-align: left; cursor: pointer; }
.icon { font-size: 23px; }
.text { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 2px; }
.text strong { color: var(--color-ink); font-size: 14px; }
.text small { overflow: hidden; color: var(--color-muted); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.chevron { color: var(--color-muted); font-size: 22px; }
.back-link { border: 0; background: none; color: var(--accent); font-size: 13px; cursor: pointer; margin-bottom: 10px; }
.empty { color: var(--color-muted); text-align: center; padding: 26px; }
</style>