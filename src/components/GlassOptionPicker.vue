<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { setBackHandler } from '@/utils/backHandler';

interface GlassPickerOption {
  value: string;
  label: string;
  icon?: string;
  description?: string;
}

const props = withDefaults(defineProps<{
  modelValue: string;
  options: GlassPickerOption[];
  title?: string;
  placeholder?: string;
  disabled?: boolean;
}>(), { title: '请选择', placeholder: '请选择', disabled: false });
const emit = defineEmits<{ (event: 'update:modelValue', value: string): void }>();
const open = ref(false);
const listRef = ref<HTMLElement | null>(null);
let disposeBack: (() => void) | null = null;

const selected = () => props.options.find((option) => option.value === props.modelValue) ?? null;

async function show() {
  if (props.disabled) return;
  open.value = true;
  disposeBack?.();
  disposeBack = setBackHandler(() => { open.value = false; return true; });
  await nextTick();
  listRef.value?.querySelector<HTMLElement>('.glass-option.active')?.scrollIntoView({ block: 'nearest' });
}

function close() {
  open.value = false;
  disposeBack?.();
  disposeBack = null;
}

function choose(option: GlassPickerOption) {
  emit('update:modelValue', option.value);
  close();
}

watch(() => props.disabled, (disabled) => { if (disabled) close(); });
onBeforeUnmount(() => disposeBack?.());
</script>

<template>
  <button type="button" class="glass-picker-trigger" :disabled="disabled" :aria-expanded="open" aria-haspopup="listbox" @click="show">
    <span v-if="selected()?.icon" class="glass-picker-trigger-icon">{{ selected()?.icon }}</span>
    <span class="glass-picker-trigger-label" :class="{ muted: !selected() }">{{ selected()?.label ?? placeholder }}</span>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
  </button>
  <Teleport to="body">
    <Transition name="glass-picker-pop">
      <div v-if="open" class="glass-picker-layer" @click.self="close">
        <section class="glass-modal glass-picker-sheet" role="dialog" aria-modal="true" :aria-label="title">
          <header class="glass-picker-head"><div><span class="glass-picker-mark">✦</span><h2>{{ title }}</h2></div><button type="button" class="glass-picker-close" aria-label="关闭选择" @click="close">×</button></header>
          <div ref="listRef" class="glass-picker-list" role="listbox">
            <button v-for="option in options" :key="option.value" type="button" class="glass-option" :class="{ active: option.value === modelValue }" role="option" :aria-selected="option.value === modelValue" @click="choose(option)">
              <span v-if="option.icon" class="glass-option-icon">{{ option.icon }}</span>
              <span class="glass-option-copy"><strong>{{ option.label }}</strong><small v-if="option.description">{{ option.description }}</small></span>
              <svg v-if="option.value === modelValue" class="glass-option-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4 10-10" /></svg>
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.glass-picker-trigger { display: flex; align-items: center; gap: 7px; width: 100%; min-width: 0; min-height: 38px; border: 1px solid var(--glass-border); border-radius: 14px; background: var(--field-bg); padding: 8px 10px; color: var(--color-ink); font: inherit; font-size: calc(13px * var(--font-scale-control)); font-weight: 550; text-align: left; cursor: pointer; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .16); transition: border-color .15s ease, box-shadow .15s ease; }
.glass-picker-trigger:focus-visible { outline: 0; border-color: rgba(79, 140, 255, .58); box-shadow: 0 0 0 3px rgba(79, 140, 255, .12); }
.glass-picker-trigger:disabled { opacity: .52; cursor: wait; }
.glass-picker-trigger-icon { flex: none; font-size: calc(15px * var(--font-scale-body)); }
.glass-picker-trigger-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.glass-picker-trigger-label.muted { color: var(--color-muted); }
.glass-picker-trigger svg { flex: none; width: 14px; height: 14px; fill: none; stroke: var(--color-muted); stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.glass-picker-layer { position: fixed; inset: 0; z-index: 115; display: flex; align-items: center; justify-content: center; padding: 18px; background: rgba(15, 23, 42, .32); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
.glass-picker-sheet { display: flex; flex-direction: column; width: min(100%, 410px); max-height: min(72vh, 540px); overflow: hidden; padding: 15px; }
.glass-picker-head { display: flex; flex: none; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.glass-picker-head > div { display: flex; align-items: center; gap: 8px; min-width: 0; }
.glass-picker-mark { display: grid; place-items: center; width: 29px; min-height: 29px; height: auto; border-radius: 10px; background: rgba(79, 140, 255, .13); color: var(--accent); font-size: calc(13px * var(--font-scale-control)); }
.glass-picker-head h2 { margin: 0 !important; font-size: calc(17px * var(--font-scale-heading)) !important; line-height: 1.3; }
.glass-picker-close { display: grid; place-items: center; flex: none; width: 31px; min-height: 31px; height: auto; border: 0; border-radius: 10px; background: var(--control-bg); color: var(--color-muted); font-size: calc(21px * var(--font-scale-title)); line-height: 1; cursor: pointer; }
.glass-picker-list { display: flex; flex: 1; flex-direction: column; gap: 5px; min-height: 0; padding: 7px; overflow-y: auto; border: 1px solid var(--glass-border); border-radius: 17px; background: var(--surface-tint); overscroll-behavior: contain; }
.glass-option { display: flex; flex: none; align-items: center; gap: 9px; width: 100%; min-height: 46px; border: 1px solid transparent; border-radius: 13px; background: transparent; padding: 8px 9px; color: var(--color-ink); text-align: left; cursor: pointer; }
.glass-option.active { border-color: rgba(79, 140, 255, .28); background: rgba(79, 140, 255, .11); }
.glass-option-icon { display: grid; place-items: center; flex: none; width: 29px; min-height: 29px; height: auto; border-radius: 10px; background: var(--control-bg); font-size: calc(16px * var(--font-scale-heading)); }
.glass-option-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 2px; }
.glass-option-copy strong { overflow: hidden; font-size: calc(13px * var(--font-scale-control)); font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
.glass-option-copy small { color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); line-height: 1.35; }
.glass-option-check { flex: none; width: 17px; height: 17px; fill: none; stroke: var(--accent); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.glass-picker-pop-enter-active, .glass-picker-pop-leave-active { transition: opacity .16s ease, transform .18s cubic-bezier(.2, .8, .2, 1); }
.glass-picker-pop-enter-from, .glass-picker-pop-leave-to { opacity: 0; transform: translateY(7px) scale(.97); }
@media (max-width: 480px) { .glass-picker-layer { align-items: flex-end; padding: 14px 12px calc(var(--safe-bottom) + 14px); } .glass-picker-sheet { width: 100%; max-height: 68vh; border-radius: 24px !important; } }
</style>
