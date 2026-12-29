<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { navEntries } from '@/router';
import { getServiceRegistry } from '@/services/runtime';
import {
  FONT_SIZE_CATEGORIES,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_SIZE_STEP,
  usePreferencesStore,
  type FontSizeCategory,
} from '@/stores/preferences';
import type { Category } from '@/types/models';

defineProps<{ section?: 'style' }>();

const preferences = usePreferencesStore();
const categories = ref<Category[]>([]);
const fontScaleCopy: Record<FontSizeCategory, { label: string; description: string }> = {
  title: { label: '页面与详情标题', description: '页面大标题、详情标题和设置页标题' },
  heading: { label: '区块与卡片标题', description: '设置分组、弹窗标题和卡片主题' },
  body: { label: '正文内容', description: '正文、段落和设置项名称' },
  control: { label: '按钮与表单', description: '设置选项、按钮、输入和下拉菜单' },
  caption: { label: '辅助与导航', description: '设置说明、时间、状态和导航小字' },
};
const fontScaleCategories = FONT_SIZE_CATEGORIES.map((value) => ({ value, ...fontScaleCopy[value] }));

const orderedCategories = computed(() => {
  const order = preferences.categoryOrder;
  return [...categories.value].sort((a, b) => {
    const ai = order.indexOf(a.id);
    const bi = order.indexOf(b.id);
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
  });
});
const visibleNavCount = computed(() => preferences.navOrder.length - preferences.hiddenNav.length);
const themeSummary = computed(() => {
  const theme = preferences.theme === 'system' ? '跟随系统' : preferences.theme === 'dark' ? '深色' : '浅色';
  const height = preferences.cardHeight === 'compact' ? '紧凑卡片' : preferences.cardHeight === 'comfortable' ? '舒适卡片' : '标准卡片';
  return `${theme} · ${height}`;
});

async function loadCategories() {
  categories.value = await getServiceRegistry().category.listEnabled();
}

function updateFontScale(category: FontSizeCategory, event: Event) {
  preferences.setFontSize(category, Number((event.target as HTMLInputElement).value));
}

function nudgeFontScale(category: FontSizeCategory, delta: number) {
  preferences.setFontSize(category, preferences.fontSizes[category] + delta);
}

function moveNav(index: number, direction: -1 | 1) {
  const next = [...preferences.navOrder];
  const target = index + direction;
  if (target < 0 || target >= next.length) return;
  [next[index], next[target]] = [next[target] as string, next[index] as string];
  preferences.setNavOrder(next);
}

function moveCategory(index: number, direction: -1 | 1) {
  const list = orderedCategories.value.map((item) => item.id);
  const target = index + direction;
  if (target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target] as string, list[index] as string];
  preferences.setCategoryOrder(list);
}

onMounted(loadCategories);
</script>

<template>
  <section class="appearance-panel">
    <details class="appearance-fold glass-surface">
      <summary>
        <svg class="fold-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        <span class="fold-icon" aria-hidden="true">🎨</span>
        <span class="fold-copy"><strong>主题配置</strong><small>{{ themeSummary }}</small></span>
      </summary>
      <div class="fold-body">
        <label class="field"><span>主题</span><select :value="preferences.theme" @change="preferences.setTheme(($event.target as HTMLSelectElement).value as 'light' | 'dark' | 'system')"><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></label>
        <label class="field"><span>主题色</span><input type="color" :value="preferences.accent" @input="preferences.setAccent(($event.target as HTMLInputElement).value)" /></label>
        <label class="field"><span>卡片高度</span><select :value="preferences.cardHeight" @change="preferences.setCardHeight(($event.target as HTMLSelectElement).value as 'compact' | 'standard' | 'comfortable')"><option value="compact">紧凑</option><option value="standard">标准</option><option value="comfortable">舒适</option></select></label>
        <label class="field"><span>毛玻璃圆角</span><select :value="preferences.glassRadius" @change="preferences.setGlassRadius(($event.target as HTMLSelectElement).value as 'small' | 'medium' | 'large')"><option value="small">小圆角</option><option value="medium">标准</option><option value="large">大圆角</option></select></label>
        <label class="field"><span>毛玻璃模糊</span><select :value="preferences.glassBlur" @change="preferences.setGlassBlur(($event.target as HTMLSelectElement).value as 'light' | 'standard' | 'strong')"><option value="light">轻</option><option value="standard">标准</option><option value="strong">强</option></select></label>
        <label class="field"><span>毛玻璃通透度</span><select :value="preferences.glassOpacity" @change="preferences.setGlassOpacity(($event.target as HTMLSelectElement).value as 'clear' | 'standard' | 'solid')"><option value="clear">清透</option><option value="standard">标准</option><option value="solid">更实</option></select></label>
        <div class="action-row"><button type="button" class="button" @click="preferences.resetAppearance">恢复默认外观</button></div>
      </div>
    </details>

    <details class="appearance-fold glass-surface">
      <summary>
        <svg class="fold-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        <span class="fold-icon" aria-hidden="true">🔤</span>
        <span class="fold-copy"><strong>字体大小</strong><small>五类文字独立缩放 · 设置项同步生效</small></span>
      </summary>
      <div class="fold-body font-size-body">
        <div class="font-size-toolbar"><small>85%–125% · 每档 5%</small><button type="button" class="font-reset" @click="preferences.resetFontSizes">恢复默认字号</button></div>
        <label v-for="item in fontScaleCategories" :key="item.value" class="font-size-row">
          <span class="font-size-copy"><b>{{ item.label }}</b><small>{{ item.description }}</small></span>
          <span class="font-size-control">
            <button type="button" :disabled="preferences.fontSizes[item.value] <= FONT_SIZE_MIN" :aria-label="`${item.label}减小字号`" @click="nudgeFontScale(item.value, -FONT_SIZE_STEP)">−</button>
            <input type="range" :min="FONT_SIZE_MIN" :max="FONT_SIZE_MAX" :step="FONT_SIZE_STEP" :value="preferences.fontSizes[item.value]" :aria-label="item.label" @input="updateFontScale(item.value, $event)" />
            <button type="button" :disabled="preferences.fontSizes[item.value] >= FONT_SIZE_MAX" :aria-label="`${item.label}增大字号`" @click="nudgeFontScale(item.value, FONT_SIZE_STEP)">＋</button>
            <output>{{ preferences.fontSizes[item.value] }}%</output>
          </span>
        </label>
      </div>
    </details>

    <details class="appearance-fold glass-surface">
      <summary>
        <svg class="fold-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        <span class="fold-icon" aria-hidden="true">🗂️</span>
        <span class="fold-copy"><strong>分类排序</strong><small>{{ orderedCategories.length }} 个分类 · 顺序与显示</small></span>
      </summary>
      <div class="fold-body">
        <div v-if="categories.length === 0" class="muted-note">暂无启用分类。</div>
        <div v-else class="order-list">
          <div v-for="(category, index) in orderedCategories" :key="category.id" class="order-row">
            <span>{{ category.icon }} {{ category.name }}</span>
            <div class="row-actions"><button type="button" :disabled="index === 0" @click="moveCategory(index, -1)">↑</button><button type="button" :disabled="index === orderedCategories.length - 1" @click="moveCategory(index, 1)">↓</button><button type="button" @click="preferences.toggleCategory(category.id)">{{ preferences.hiddenCategories.includes(category.id) ? '显示' : '隐藏' }}</button></div>
          </div>
        </div>
        <button type="button" class="text-action" @click="preferences.resetCategories">恢复默认分类顺序</button>
      </div>
    </details>

    <details class="appearance-fold glass-surface">
      <summary>
        <svg class="fold-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        <span class="fold-icon" aria-hidden="true">🧭</span>
        <span class="fold-copy"><strong>底部导航</strong><small>{{ visibleNavCount }} 个入口 · 顺序与显隐</small></span>
      </summary>
      <div class="fold-body">
        <div class="order-list">
          <div v-for="(id, index) in preferences.navOrder" :key="id" class="order-row">
            <span>{{ navEntries.find((entry) => entry.path.slice(1) === id)?.label ?? id }}</span>
            <div class="row-actions"><button type="button" :disabled="index === 0" @click="moveNav(index, -1)">↑</button><button type="button" :disabled="index === preferences.navOrder.length - 1" @click="moveNav(index, 1)">↓</button><button type="button" :disabled="preferences.navOrder.length - preferences.hiddenNav.length <= 1 && !preferences.hiddenNav.includes(id)" @click="preferences.toggleNav(id)">{{ preferences.hiddenNav.includes(id) ? '显示' : '隐藏' }}</button></div>
          </div>
        </div>
        <button type="button" class="text-action" @click="preferences.resetNavigation">恢复默认导航</button>
      </div>
    </details>
  </section>
</template>

<style scoped>
.appearance-panel { display: flex; flex-direction: column; gap: 10px; }
.appearance-fold { overflow: hidden; border-radius: 20px; }
.appearance-fold > summary { display: flex; align-items: center; gap: 9px; min-height: 52px; padding: 8px 12px; color: var(--color-ink); list-style: none; cursor: pointer; user-select: none; }
.appearance-fold > summary::-webkit-details-marker { display: none; }
.fold-chevron { flex: none; width: 16px; height: 16px; fill: none; stroke: var(--color-muted); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform .18s ease; }
.appearance-fold[open] .fold-chevron { transform: rotate(90deg); }
.fold-icon { display: grid; place-items: center; flex: none; width: 32px; min-height: 32px; height: auto; border-radius: 11px; background: rgba(79,140,255,.1); font-size: calc(16px * var(--font-scale-heading)); }
.fold-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 1px; }
.fold-copy strong { color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); font-weight: 700; }
.fold-copy small { overflow: hidden; color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.fold-body { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-top: 1px solid var(--separator); }
.field { display: flex; flex-direction: column; gap: 5px; color: var(--color-ink); font-size: calc(12px * var(--font-scale-control)); font-weight: 600; }
.field input, .field select { width: 100%; border: 1px solid var(--glass-border); border-radius: 14px; padding: 10px 11px; background: rgba(255,255,255,.55); color: var(--color-ink); font: inherit; font-weight: 400; }
.font-size-body { gap: 0; }
.font-size-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 7px; }
.font-size-toolbar small { color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); }
.font-reset { flex: none; min-height: 28px; padding: 5px 9px; border: 1px solid rgba(79,110,247,.2); border-radius: 999px; background: rgba(79,110,247,.09); color: var(--accent); font-size: calc(10.5px * var(--font-scale-caption)); font-weight: 650; cursor: pointer; }
.font-reset:active { transform: scale(.95); }
.font-size-row { display: grid; grid-template-columns: minmax(0,1fr) minmax(166px,190px); align-items: center; gap: 9px; min-height: 42px; padding: 7px 2px; border-top: 1px solid var(--separator); }
.font-size-copy { display: flex; min-width: 0; flex-direction: column; gap: 1px; }
.font-size-copy b { color: var(--color-ink); font-size: calc(12.5px * var(--font-scale-control)); font-weight: 650; }
.font-size-copy small { overflow: hidden; color: var(--color-muted); font-size: calc(9.5px * var(--font-scale-caption)); line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.font-size-control { display: grid; grid-template-columns: 28px minmax(54px,1fr) 28px 39px; align-items: center; gap: 4px; min-width: 0; }
.font-size-control button { display: grid; place-items: center; width: 28px; min-height: 28px; height: auto; padding: 0; border: 1px solid var(--glass-border); border-radius: 9px; background: var(--control-bg); color: var(--accent); font-size: calc(15px * var(--font-scale-body)); font-weight: 700; line-height: 1; cursor: pointer; }
.font-size-control button:disabled { opacity: .32; cursor: not-allowed; }
.font-size-control button:active:not(:disabled) { transform: scale(.92); }
.font-size-control input[type="range"] { width: 100%; min-width: 0; margin: 0; padding: 0; accent-color: var(--accent); }
.font-size-control output { color: var(--color-muted); font-size: calc(10px * var(--font-scale-caption)); font-variant-numeric: tabular-nums; font-weight: 700; text-align: right; }
.order-list { display: flex; flex-direction: column; gap: 7px; }
.order-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 10px; border: 1px solid var(--glass-border); border-radius: 14px; background: rgba(255,255,255,.34); }
.order-row > span { min-width: 0; color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); }
.row-actions, .action-row { display: flex; flex-wrap: wrap; gap: 7px; }
.row-actions button { min-height: 29px; border: 1px solid var(--glass-border); border-radius: 10px; padding: 5px 8px; background: rgba(255,255,255,.5); color: var(--accent); cursor: pointer; }
.row-actions button:disabled { opacity: .35; cursor: not-allowed; }
.text-action { align-self: flex-start; border: 0; background: none; color: var(--accent); font-size: calc(12px * var(--font-scale-control)); cursor: pointer; }
.button { display: inline-flex; align-items: center; min-height: 38px; border: 1px solid var(--glass-border); border-radius: 13px; padding: 8px 13px; background: rgba(255,255,255,.5); color: var(--color-ink); font-size: calc(13px * var(--font-scale-control)); cursor: pointer; }
.muted-note { margin: 0; color: var(--color-muted); font-size: calc(12px * var(--font-scale-control)); line-height: 1.55; }
[data-theme="dark"] .order-row, [data-theme="dark"] .field input, [data-theme="dark"] .field select, [data-theme="dark"] .row-actions button, [data-theme="dark"] .button { background: rgba(255,255,255,.065); }
@media (max-width: 430px) { .font-size-row { grid-template-columns: minmax(0,1fr); gap: 5px; } .font-size-control { width: 100%; } }
@media (prefers-reduced-motion: reduce) { .fold-chevron { transition: none; } }
</style>
