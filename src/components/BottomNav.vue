<script setup lang="ts">
import { computed } from 'vue';
import { navEntries } from '@/router';
import { usePreferencesStore } from '@/stores/preferences';

const preferences = usePreferencesStore();

const items = computed(() => preferences.navOrder.map((id) => navEntries.find((entry) => entry.path.slice(1) === id)).filter((entry): entry is (typeof navEntries)[number] => Boolean(entry && !preferences.hiddenNav.includes(entry.path.slice(1)))));

const icons: Record<string, string> = {
  memo: 'M7 4h10v16H7zM4 6h2v12H4zM18 6h2v12h-2z',
  assistant: 'M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z',
  alarm: 'M12 6a7 7 0 100 14 7 7 0 000-14zm0 3v4l3 2',
  settings: 'M12 8.5A3.5 3.5 0 100 12a3.5 3.5 0 000-3.5zM10 3h4l.7 2.2 1.7-.6 1.3 2.2-.8 2.1.8 2.1-1.3 2.2-1.7-.6L13 15h-2l-.7-2.2-1.7.6-1.3-2.2.8-2.1-.8-2.1 1.3-2.2 1.7.6z',
};
</script>

<template>
  <nav class="bottom-nav" aria-label="主导航">
    <RouterLink
      v-for="entry in items"
      :key="entry?.path"
      :to="entry.path"
      class="nav-item"
      active-class="nav-item-active"
    >
      <svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path :d="icons[entry.icon]" fill="none" stroke="currentColor" stroke-width="1.7" />
      </svg>
      <span>{{ entry.label }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.bottom-nav {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  background: rgba(255, 255, 255, 0.96);
  border-top: 1px solid var(--color-line);
  padding-bottom: var(--safe-bottom);
}

.nav-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 9px 4px 10px;
  color: var(--color-muted);
  text-decoration: none;
  font-size: 12px;
}

.nav-item-active {
  color: var(--color-brand);
}

.nav-icon {
  width: 22px;
  height: 22px;
}
</style>
