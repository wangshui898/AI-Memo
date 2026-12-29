<script setup lang="ts">
defineProps<{ label: string }>();
const emit = defineEmits<{ (event: 'click'): void }>();
</script>

<template>
  <button type="button" class="back-button" :aria-label="label" @click="emit('click')">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" /></svg>
  </button>
</template>

<style scoped>
.back-button { display: grid; place-items: center; flex: none; width: 40px; height: 40px; padding: 0; border: 1px solid var(--glass-border); border-radius: 50%; background: var(--glass-bg); color: var(--color-navy); cursor: pointer; box-shadow: var(--glass-shadow); backdrop-filter: blur(var(--glass-blur)) saturate(150%); -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(150%); transition: transform .16s ease, background .16s ease, box-shadow .16s ease; }
.back-button svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.back-button:active { transform: scale(.92); }
[data-theme="dark"] .back-button { border-color: rgba(255,255,255,.14); background: rgba(30,41,59,.58); color: #eef4ff; }
@media (prefers-reduced-motion: reduce) { .back-button { transition: none; } }
</style>
