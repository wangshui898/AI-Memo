<script setup lang="ts">
import { computed } from 'vue';
import { navEntries } from '@/router';
import { usePreferencesStore } from '@/stores/preferences';
import { useMemoStore } from '@/stores/memo';
import { useKeyboardVisibility } from '@/composables/useKeyboardVisibility';
import { useRoute } from 'vue-router';

const preferences = usePreferencesStore();
const memoStore = useMemoStore();
const route = useRoute();
const { keyboardVisible } = useKeyboardVisibility();

function onNavigate(path: string) {
  if (path === '/memo') {
    // 从其它页签进入时由 MemoHome 挂载后的静默刷新统一处理，避免重复查询。
    void memoStore.resetSmartFilter(route.name === 'memo');
  }
}

const items = computed(() =>
  preferences.navOrder
    .map((id) => navEntries.find((entry) => entry.path.slice(1) === id))
    .filter((entry): entry is (typeof navEntries)[number] => Boolean(entry && !preferences.hiddenNav.includes(entry.path.slice(1)))),
);

const icons: Record<string, string[]> = {
  memo: ['M7 3.5h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z', 'M8.5 8h7M8.5 12h7M8.5 16h4'],
  assistant: ['M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H11l-4.5 3.5V16A2.5 2.5 0 0 1 4 13.5v-7Z', 'M8.5 9.5h.01M12 9.5h.01M15.5 9.5h.01'],
  alarm: ['M12 7a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z', 'M12 10v3.5l2.2 1.3', 'M5.5 4.5 3.5 6.5M18.5 4.5l2 2'],
  notes: ['M6 3.5h9l3 3V20a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 20V5A1.5 1.5 0 0 1 6.5 3.5H6Z', 'M14.5 3.5V7H18', 'M8.5 11h7M8.5 15h5'],
};
</script>

<template>
  <nav class="bottom-nav" :class="{ 'keyboard-hidden': keyboardVisible }" :aria-hidden="keyboardVisible || undefined" aria-label="主导航">
    <RouterLink
      v-for="item in items"
      :key="item.path"
      :to="item.path"
      class="nav-item"
      active-class="nav-item-active"
      @click="onNavigate(item.path)"
    >
      <svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path v-for="(d, index) in icons[item.icon]" :key="index" :d="d" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span>{{ item.label }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.bottom-nav {
  position: fixed;
  left: max(14px, calc((100vw - 760px) / 2 + 14px));
  right: max(14px, calc((100vw - 760px) / 2 + 14px));
  bottom: calc(var(--bottom-nav-offset) + var(--safe-bottom));
  z-index: 30;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 4px;
  min-height: var(--bottom-nav-height);
  height: auto;
  padding: 6px 8px;
  border: 1px solid var(--glass-border);
  border-radius: 24px;
  background: linear-gradient(145deg, #eef4ff 0%, #f6f2ff 52%, #eaf8f7 100%);
  box-shadow: var(--glass-shadow-float);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  transition: transform .22s cubic-bezier(.2, .8, .2, 1), opacity .18s ease;
}
.bottom-nav.keyboard-hidden { opacity: 0; pointer-events: none; transform: translateY(calc(100% + var(--safe-bottom) + 18px)) scale(.96); }
[data-theme="dark"] .bottom-nav { background: linear-gradient(145deg, #0f172a 0%, #151c32 52%, #112124 100%); }
.nav-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 0;
  gap: 2px;
  padding: 4px;
  border-radius: 18px;
  color: var(--color-muted);
  text-decoration: none;
  font-size: calc(10.5px * var(--font-scale-caption));
  font-weight: 500;
  line-height: 1.2;
  transition: color .18s ease, background .18s ease, transform .18s ease;
}
.nav-item:active { transform: scale(.96); }
.nav-item-active {
  background: var(--active-bg);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .26), 0 4px 12px rgba(38, 52, 96, .07);
  color: var(--accent);
  font-weight: 600;
}
.nav-icon { width: 21px; height: 21px; }
</style>
