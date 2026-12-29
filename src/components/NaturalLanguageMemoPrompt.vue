<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';

const props = defineProps<{ processing?: boolean }>();
const emit = defineEmits<{ (event: 'recognize', text: string): void }>();

const open = ref(false);
const text = ref('');
const inputRef = ref<HTMLInputElement | null>(null);
const canSubmit = computed(() => Boolean(text.value.trim()) && !props.processing);

async function toggle() {
  if (props.processing) return;
  if (open.value) {
    dismiss();
    return;
  }
  open.value = true;
  await nextTick();
  inputRef.value?.focus();
}

/** 点击输入条外任意位置（包括再次点识别按钮）都丢弃未提交文字。 */
function dismiss() {
  if (props.processing) return;
  open.value = false;
  text.value = '';
}

function close() {
  dismiss();
}

function submit() {
  const clean = text.value.trim();
  if (!clean || !canSubmit.value) return;
  // 移动端先失焦会改变可视区域并吞掉随后的一次 click；提交时主动收起输入法，由 pointerdown 一次完成识别。
  inputRef.value?.blur();
  if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  open.value = false;
  text.value = '';
  emit('recognize', clean);
}
</script>

<template>
  <div class="natural-language-helper">
    <button
      type="button"
      class="natural-language-launcher"
      :class="{ busy: props.processing }"
      :disabled="props.processing"
      :aria-expanded="open"
      aria-controls="memo-natural-language-bar"
      :aria-label="props.processing ? '正在识别自然语言' : '识别自然语言'"
      @click="toggle"
    >
      <span class="natural-language-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M4 6.2A2.7 2.7 0 0 1 6.7 3.5h7.6A2.7 2.7 0 0 1 17 6.2v3.6a2.7 2.7 0 0 1-2.7 2.7H9.8L6.9 15v-2.5A2.7 2.7 0 0 1 4 9.8V6.2Z" />
          <path d="M17 8.7h.4a2.6 2.6 0 0 1 2.6 2.6v3.1a2.6 2.6 0 0 1-1.7 2.4v2L15.8 17h-3.1a2.6 2.6 0 0 1-2.3-1.4" />
          <path d="M8 7.2h.01M11 7.2h.01M14 7.2h.01" />
        </svg>
      </span>
      <span class="natural-language-label">识别自然语言</span>
    </button>

    <div v-if="open" class="natural-language-dismiss" aria-hidden="true" @pointerdown.stop @click.stop="dismiss"></div>
    <Transition name="natural-language-pop">
      <div v-if="open" id="memo-natural-language-bar" class="natural-language-dock">
        <form class="natural-language-bar" @submit.prevent="submit">
          <div class="natural-language-field">
            <input
              ref="inputRef"
              v-model="text"
              type="text"
              maxlength="500"
              enterkeyhint="done"
              autocomplete="off"
              placeholder="输入一句话，例如：明天下午三点开会"
              aria-label="输入需要识别的自然语言"
            />
            <button type="submit" class="natural-language-recognize" :disabled="!canSubmit" aria-label="识别自然语言并填入表单" @pointerdown.prevent.stop="submit" @click.stop="submit">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5c.6 4.5 2 5.9 6.5 6.5-4.5.6-5.9 2-6.5 6.5-.6-4.5-2-5.9-6.5-6.5 4.5-.6 5.9-2 6.5-6.5Z" /><path d="M18.2 15.2c.25 1.75.85 2.35 2.6 2.6-1.75.25-2.35.85-2.6 2.6-.25-1.75-.85-2.35-2.6-2.6 1.75-.25 2.35-.85 2.6-2.6Z" /></svg>
            </button>
          </div>
          <div class="natural-language-meta">
            <span>文字输入 · 自动填入表单，不会录音</span>
            <button type="button" @click="close">取消</button>
          </div>
        </form>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.natural-language-helper { flex: none; }
.natural-language-launcher { display: inline-flex; flex-direction: row; align-items: center; flex: none; gap: 6px; min-height: 44px; padding: 0 11px 0 8px; border: 1px solid rgba(255, 255, 255, .34); border-radius: 15px; background: linear-gradient(135deg, #3b82f6 0%, #6d5dfc 54%, #0eaaa7 100%); box-shadow: 0 8px 20px rgba(79, 110, 247, .34), inset 0 1px 0 rgba(255, 255, 255, .26); color: #fff; cursor: pointer; transition: transform .16s ease, box-shadow .16s ease, filter .16s ease; }
.natural-language-launcher:active { transform: scale(.955); filter: brightness(.96); }
.natural-language-launcher:focus-visible { outline: 2px solid rgba(79, 140, 255, .62); outline-offset: 2px; }
.natural-language-launcher:disabled { cursor: wait; }
.natural-language-icon { display: grid; place-items: center; flex: none; width: 29px; height: 29px; border: 1px solid rgba(255, 255, 255, .28); border-radius: 10px; background: rgba(255, 255, 255, .17); color: #fff; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .2); }
.natural-language-launcher.busy .natural-language-icon { animation: naturalLanguagePulse 1.1s ease-in-out infinite; }
.natural-language-icon svg { width: 21px; height: 21px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.natural-language-label { color: #fff; font-size: calc(11.5px * var(--font-scale-control)); font-weight: 750; line-height: 1.2; letter-spacing: .1px; white-space: nowrap; text-shadow: 0 1px 2px rgba(24, 37, 94, .2); }
.natural-language-dock { position: fixed; right: max(16px, calc((100vw - 760px) / 2 + 16px)); bottom: calc(var(--nav-clearance) + 6px); left: max(16px, calc((100vw - 760px) / 2 + 16px)); z-index: 42; }
.natural-language-dismiss { position: fixed; inset: 0; z-index: 41; background: transparent; -webkit-tap-highlight-color: transparent; }
.natural-language-bar { display: flex; flex-direction: column; gap: 5px; width: 100%; padding: 7px; border: 1px solid var(--glass-border); border-radius: 19px; background: linear-gradient(145deg, rgba(238, 244, 255, .98), rgba(246, 242, 255, .98) 52%, rgba(234, 248, 247, .98)); box-shadow: 0 13px 34px rgba(38, 52, 96, .2); }
[data-theme="dark"] .natural-language-bar { background: linear-gradient(145deg, rgba(15, 23, 42, .98), rgba(21, 28, 50, .98) 52%, rgba(17, 33, 36, .98)); box-shadow: 0 13px 34px rgba(0, 0, 0, .4); }
.natural-language-field { display: flex; align-items: center; gap: 6px; min-width: 0; }
.natural-language-field input { flex: 1; min-width: 0; min-height: 40px; height: auto; padding: 0 12px; border: 1px solid var(--glass-border); border-radius: 13px; outline: 0; background: var(--field-bg); color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); caret-color: var(--accent); appearance: none; -webkit-appearance: none; box-shadow: none; }
.natural-language-field input:focus { border-color: rgba(79, 110, 247, .42); box-shadow: none; }
.natural-language-field input::placeholder { color: var(--color-muted); opacity: .72; }
.natural-language-recognize { display: grid; place-items: center; flex: 0 0 auto; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 13px; background: var(--accent); color: #fff; box-shadow: 0 6px 14px rgba(79, 110, 247, .24); cursor: pointer; transition: transform .16s ease, opacity .16s ease; }
.natural-language-recognize:active { transform: scale(.94); }
.natural-language-recognize:disabled { opacity: .42; cursor: not-allowed; box-shadow: none; }
.natural-language-recognize svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.65; stroke-linecap: round; stroke-linejoin: round; }
.natural-language-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 4px; color: var(--color-muted); font-size: calc(9.5px * var(--font-scale-caption)); line-height: 1.35; }
.natural-language-meta button { border: 0; padding: 1px 3px; background: transparent; color: var(--accent); font-size: calc(10px * var(--font-scale-caption)); cursor: pointer; }
.natural-language-pop-enter-active, .natural-language-pop-leave-active { transition: opacity .17s ease, transform .19s ease; }
.natural-language-pop-enter-from, .natural-language-pop-leave-to { opacity: 0; transform: translateY(10px) scale(.985); }
@keyframes naturalLanguagePulse { 0%, 100% { opacity: .55; transform: scale(.97); } 50% { opacity: .9; transform: scale(1); } }
@media (prefers-reduced-motion: reduce) {
  .natural-language-launcher, .natural-language-icon, .natural-language-recognize, .natural-language-pop-enter-active, .natural-language-pop-leave-active { transition: none; }
  .natural-language-launcher.busy .natural-language-icon { animation: none; }
}
</style>
