<script setup lang="ts">
import { computed } from 'vue';
import { modelIconUrl } from '@/constants/modelIcons';

const props = withDefaults(defineProps<{ iconId?: string | null; label?: string; size?: number }>(), { size: 32 });
const source = computed(() => modelIconUrl(props.iconId));
const fallback = computed(() => props.label?.trim().slice(0, 1).toUpperCase() || '模');
</script>

<template>
  <span class="model-brand-icon" :style="{ width: `${props.size}px`, height: `${props.size}px` }" aria-hidden="true">
    <img v-if="source" :src="source" alt="" draggable="false" />
    <span v-else>{{ fallback }}</span>
  </span>
</template>

<style scoped>
.model-brand-icon { display: grid; place-items: center; flex: 0 0 auto; overflow: hidden; border: 1px solid rgba(148, 163, 184, .2); border-radius: 30%; background: rgba(255, 255, 255, .88); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .75); color: #43516a; font-size: calc(12px * var(--font-scale-control)); font-weight: 750; line-height: 1; }
.model-brand-icon img { display: block; width: 72%; height: 72%; object-fit: contain; }
[data-theme="dark"] .model-brand-icon { background: rgba(241, 245, 255, .92); border-color: rgba(255, 255, 255, .14); }
</style>
