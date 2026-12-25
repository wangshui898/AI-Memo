<script setup lang="ts">
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import OnboardingOverlay from '@/components/OnboardingOverlay.vue';
import { usePreferencesStore } from '@/stores/preferences';
import BottomNav from '@/components/BottomNav.vue';

const preferences = usePreferencesStore();
</script>

<template>
  <main class="app-shell">
    <RouterView />
    <OnboardingOverlay v-if="!preferences.onboardingDone" />
    <ConfirmDialog />
    <BottomNav />
  </main>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
}
</style>
