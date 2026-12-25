<script setup lang="ts">
import CategoryManager from '@/components/CategoryManager.vue';
</script>

<template>
  <section class="page settings-page">
    <h1 class="page-title">设置</h1>
    <p class="page-subtitle">管理分类与后续的模型、提醒、数据设置。</p>
    <div class="settings-card">
      <CategoryManager />
    </div>
  </section>
</template>

<style scoped>
.settings-page {
  padding-bottom: calc(88px + var(--safe-bottom));
}

.settings-card {
  padding: 16px;
  border: 1px solid var(--color-line);
  border-radius: 16px;
  background: #fff;
}
</style>