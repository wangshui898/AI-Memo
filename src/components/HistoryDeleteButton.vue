<script setup lang="ts">
withDefaults(defineProps<{ label: string; disabled?: boolean }>(), { disabled: false });
const emit = defineEmits<{ (event: 'delete'): void }>();
</script>

<template>
  <button type="button" class="history-delete" :disabled="disabled" :aria-label="label" :title="label" @click.stop="emit('delete')">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M7 7l.8 12.5h8.4L17 7M10 10.5v6M14 10.5v6" /></svg>
  </button>
</template>

<style scoped>
.history-delete { display: grid; place-items: center; flex: none; width: 27px; height: 27px; margin-right: 3px; padding: 0; border: 0; border-radius: 9px; background: var(--danger-surface); color: var(--danger); cursor: pointer; transition: transform .15s ease, opacity .15s ease, filter .15s ease; }
.history-delete:active:not(:disabled) { transform: scale(.9); }
.history-delete:hover:not(:disabled) { filter: brightness(.96); }
.history-delete:disabled { opacity: .38; cursor: default; }
.history-delete svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
</style>
