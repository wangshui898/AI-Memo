<script setup lang="ts">
import BottomNav from '@/components/BottomNav.vue';
</script>

<template>
  <main class="app-shell">
    <RouterView />
    <BottomNav />
  </main>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
}
</style>
