<script setup lang="ts">
import { useUiStore } from '@/stores/ui';

const ui = useUiStore();
</script>

<template>
  <Transition name="confirm-fade">
    <div v-if="ui.confirmVisible" class="glass-confirm-mask" @click.self="ui.resolveConfirm(false)">
      <div class="glass-confirm-card" role="alertdialog" aria-modal="true" :aria-label="ui.confirmTitle">
        <h2>{{ ui.confirmTitle }}</h2>
        <p v-if="ui.confirmMessage">{{ ui.confirmMessage }}</p>
        <div class="confirm-actions">
          <button type="button" class="confirm-button cancel" @click="ui.resolveConfirm(false)">{{ ui.cancelText }}</button>
          <button type="button" class="confirm-button approve" :class="{ danger: ui.confirmDanger }" @click="ui.resolveConfirm(true)">{{ ui.confirmText }}</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.glass-confirm-mask { position: fixed; inset: 0; z-index: 120; display: grid; place-items: center; padding: 24px; background: rgba(32, 37, 48, .38); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); }
.glass-confirm-card { width: min(100%, 372px); padding: 28px 22px 22px; border: 1px solid rgba(255,255,255,.68); border-radius: 32px; background: rgba(220,224,232,.78); box-shadow: 0 18px 48px rgba(25,32,48,.23); backdrop-filter: blur(30px) saturate(120%); -webkit-backdrop-filter: blur(30px) saturate(120%); text-align: center; }
h2 { margin: 0 0 12px; color: #1d2433; font-size: 23px; font-weight: 750; letter-spacing: .3px; }
p { margin: 0 auto 24px; max-width: 300px; color: #46536a; font-size: 16px; line-height: 1.55; }
.confirm-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.confirm-button { min-height: 54px; border: 0; border-radius: 19px; padding: 12px 10px; font-size: 19px; font-weight: 650; cursor: pointer; transition: transform .14s ease, filter .14s ease; }
.confirm-button:active { transform: scale(.98); }
.confirm-button.cancel { background: rgba(197,202,212,.82); color: #202a3b; }
.confirm-button.approve { background: #4f8cff; color: #fff; box-shadow: 0 8px 20px rgba(79,140,255,.22); }
.confirm-button.approve.danger { background: #ef6a73; color: #fff; box-shadow: 0 8px 20px rgba(239,106,115,.22); }
.confirm-fade-enter-active, .confirm-fade-leave-active { transition: opacity .18s ease; }
.confirm-fade-enter-from, .confirm-fade-leave-to { opacity: 0; }
[data-theme="dark"] .glass-confirm-card { background: rgba(51,65,85,.84); border-color: rgba(255,255,255,.14); }
[data-theme="dark"] h2 { color: #f1f5f9; }
[data-theme="dark"] p { color: #cbd5e1; }
[data-theme="dark"] .confirm-button.cancel { background: rgba(100,116,139,.55); color: #edf2f7; }
</style>