<script setup lang="ts">
import { useUiStore } from '@/stores/ui';

const ui = useUiStore();
</script>

<template>
  <Transition name="confirm-fade">
    <div v-if="ui.confirmVisible" class="glass-confirm-mask" @click.self="ui.resolveConfirm(false)">
      <div class="glass-confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="app-confirm-title" :aria-describedby="ui.confirmMessage ? 'app-confirm-message' : undefined">
        <h2 id="app-confirm-title">{{ ui.confirmTitle }}</h2>
        <p v-if="ui.confirmMessage" id="app-confirm-message">{{ ui.confirmMessage }}</p>
        <div class="confirm-actions">
          <button type="button" class="confirm-button cancel" @click="ui.resolveConfirm(false)">{{ ui.cancelText }}</button>
          <button type="button" class="confirm-button approve" :class="{ danger: ui.confirmDanger }" @click="ui.resolveConfirm(true)">{{ ui.confirmText }}</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.glass-confirm-mask {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(8, 15, 30, .36);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}
.glass-confirm-card {
  position: relative;
  width: min(100%, 316px);
  padding: 24px 20px 19px;
  overflow: hidden;
  border: 1px solid var(--glass-border);
  border-radius: 22px;
  background: var(--glass-bg-strong);
  box-shadow: var(--glass-shadow-float);
  color: var(--color-ink);
  text-align: center;
  backdrop-filter: blur(var(--glass-blur)) saturate(150%);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(150%);
}
.glass-confirm-card::before {
  position: absolute;
  inset: 0 14px auto;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, .72), transparent);
  content: "";
  pointer-events: none;
}
h2 {
  margin: 0 0 9px;
  color: var(--color-ink);
  font-size: calc(17.5px * var(--font-scale-heading));
  font-weight: 650;
  line-height: 1.4;
  letter-spacing: .1px;
}
p {
  max-width: 272px;
  margin: 0 auto 20px;
  color: var(--color-muted);
  font-size: calc(14px * var(--font-scale-body));
  line-height: 1.62;
}
.confirm-actions { display: flex; gap: 12px; }
.confirm-button {
  flex: 1;
  min-height: 44px;
  padding: 11px 10px;
  border: 0;
  border-radius: 12px;
  font-size: calc(15px * var(--font-scale-body));
  font-weight: 600;
  cursor: pointer;
  transition: transform .15s ease, filter .15s ease, opacity .15s ease;
}
.confirm-button:active { transform: scale(.97); }
.confirm-button.cancel { background: var(--separator); color: var(--color-ink); }
.confirm-button.cancel:hover { background: var(--active-bg); }
.confirm-button.approve {
  background: var(--accent);
  box-shadow: 0 8px 18px rgba(79, 110, 247, .2);
  color: #fff;
}
.confirm-button.approve.danger {
  background: var(--danger);
  box-shadow: 0 8px 18px rgba(224, 98, 107, .2);
  color: #fff;
}
.confirm-button:hover { filter: brightness(1.025); }
.confirm-fade-enter-active, .confirm-fade-leave-active { transition: opacity .18s ease; }
.confirm-fade-enter-active .glass-confirm-card, .confirm-fade-leave-active .glass-confirm-card { transition: transform .2s cubic-bezier(.2, .8, .2, 1); }
.confirm-fade-enter-from, .confirm-fade-leave-to { opacity: 0; }
.confirm-fade-enter-from .glass-confirm-card, .confirm-fade-leave-to .glass-confirm-card { transform: translateY(8px) scale(.97); }
[data-theme="dark"] .glass-confirm-card::before { opacity: .28; }
@media (prefers-reduced-motion: reduce) {
  .confirm-fade-enter-active, .confirm-fade-leave-active,
  .confirm-fade-enter-active .glass-confirm-card, .confirm-fade-leave-active .glass-confirm-card { transition: none; }
}
</style>
