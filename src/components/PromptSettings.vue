<script setup lang="ts">
import { onMounted, ref } from 'vue';
import PromptEditor from './PromptEditor.vue';
import { getServiceRegistry } from '@/services/runtime';
import type { AiAgent } from '@/types/models';

const agents = ref<AiAgent[]>([]);
const selected = ref<AiAgent | null>(null);
const loading = ref(true);

async function load() {
  loading.value = true;
  try { agents.value = await getServiceRegistry().agents.list(); }
  finally { loading.value = false; }
}

onMounted(load);
</script>

<template>
  <section class="prompt-settings">
    <p class="hint">选择智能体，查看或修改它的提示词；可随时恢复预制提示词。</p>
    <div v-if="loading" class="empty">正在加载…</div>
    <div v-else class="prompt-list">
      <button v-for="agent in agents" :key="agent.id" type="button" class="prompt-row" @click="selected = agent">
        <span class="icon">{{ agent.icon }}</span>
        <span class="text"><strong>{{ agent.name }}</strong><small>{{ agent.description || '暂无描述' }}</small></span>
        <span class="chevron">›</span>
      </button>
    </div>

    <div v-if="selected" class="prompt-modal-mask" @click.self="selected = null">
      <div class="prompt-modal-card">
        <PromptEditor :agent="selected" @close="selected = null" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.hint { margin: 0 0 12px; color: var(--color-muted); font-size: 12px; line-height: 1.6; }
.prompt-list { display: flex; flex-direction: column; }
.prompt-row { display: flex; align-items: center; gap: 11px; width: 100%; padding: 13px 4px; border: 0; border-bottom: 1px solid var(--color-line); background: transparent; color: inherit; text-align: left; cursor: pointer; }
.icon { font-size: 23px; }
.text { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 2px; }
.text strong { color: var(--color-ink); font-size: 15px; }
.text small { overflow: hidden; color: var(--color-muted); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.chevron { color: var(--color-muted); font-size: 22px; }
.empty { color: var(--color-muted); text-align: center; padding: 26px; }
.prompt-modal-mask { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 14px; background: rgba(30,41,59,.34); backdrop-filter: blur(8px); }
.prompt-modal-card { width: min(100%, 520px); max-height: 90vh; overflow-y: auto; }
.prompt-modal-card :deep(.prompt-editor) { background: #fff !important; border-radius: 22px !important; box-shadow: 0 24px 60px rgba(20,35,70,.28) !important; backdrop-filter: none !important; }
</style>