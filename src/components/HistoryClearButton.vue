<script setup lang="ts">
withDefaults(defineProps<{ disabled?: boolean; busy?: boolean; label?: string }>(), { disabled: false, busy: false, label: '清空记录' });
const emit = defineEmits<{ (event: 'clear'): void }>();
</script>

<template>
  <div class="history-footer">
    <button type="button" class="history-clear" :disabled="disabled || busy" @click="emit('clear')">
      {{ busy ? '正在清空…' : label }}
    </button>
  </div>
</template>

<style scoped>
.history-footer { display: flex; flex: none; justify-content: flex-end; padding: 7px 9px 8px; border-top: 1px solid var(--separator); }
.history-clear { display: inline-flex; align-items: center; justify-content: center; min-height: 30px; padding: 0 12px; border: 1px solid rgba(217, 83, 79, .24); border-radius: 999px; background: var(--danger-surface); color: var(--danger); font: inherit; font-size: calc(11.5px * var(--font-scale-control)); font-weight: 600; line-height: 1; white-space: nowrap; cursor: pointer; transition: transform .15s ease, opacity .15s ease; }
.history-clear:active:not(:disabled) { transform: scale(.95); }
.history-clear:disabled { opacity: .4; cursor: default; }
</style>
