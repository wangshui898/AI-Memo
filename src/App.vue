<script setup lang="ts">
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import UpdateDialog from '@/components/UpdateDialog.vue';
import OnboardingOverlay from '@/components/OnboardingOverlay.vue';
import { usePreferencesStore } from '@/stores/preferences';
import { useUiStore } from '@/stores/ui';
import BottomNav from '@/components/BottomNav.vue';

const preferences = usePreferencesStore();
const ui = useUiStore();
</script>

<template>
  <main class="app-shell">
    <RouterView />
    <OnboardingOverlay v-if="!preferences.onboardingDone" />
    <ConfirmDialog />
    <UpdateDialog />
    <BottomNav />
    <Transition name="exit-hint">
      <div v-if="ui.exitHintVisible" class="exit-hint" role="status" aria-live="polite">{{ ui.exitHintText }}</div>
    </Transition>
  </main>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
}
.exit-hint { position: fixed; right: 16px; bottom: calc(var(--nav-clearance) + 8px); left: 16px; z-index: 96; width: fit-content; max-width: calc(100vw - 32px); margin: 0 auto; padding: 9px 15px; border: 1px solid rgba(255,255,255,.78); border-radius: 999px; background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%); box-shadow: 0 12px 30px rgba(38, 52, 96, .2); color: #1c2233; font-size: calc(12px * var(--font-scale-control)); font-weight: 650; line-height: 1.4; text-align: center; pointer-events: none; }
[data-theme="dark"] .exit-hint { border-color: rgba(255,255,255,.14); background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%); box-shadow: 0 12px 30px rgba(0,0,0,.45); color: #edf2f7; }
.exit-hint-enter-active, .exit-hint-leave-active { transition: opacity .18s ease, transform .2s cubic-bezier(.2,.8,.2,1); }
.exit-hint-enter-from, .exit-hint-leave-to { opacity: 0; transform: translateY(8px) scale(.96); }
@media (prefers-reduced-motion: reduce) { .exit-hint-enter-active, .exit-hint-leave-active { transition: none; } }
</style>
