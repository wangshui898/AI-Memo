<script setup lang="ts">
import { useAppStore } from '@/stores/app';

const appStore = useAppStore();
</script>

<template>
  <section class="page">
    <h1 class="page-title">备忘录</h1>
    <p class="page-subtitle">本地优先的事项管理，数据只写入 SQLite。</p>
    <div class="card">
      首页统计、分类导航、搜索和列表将在第二阶段接入。当前阶段先保证工程、数据地基与导航外壳可用。
    </div>
    <p class="db-state">数据库状态：{{ appStore.databaseReady ? '已就绪' : '待初始化' }}</p>
  </section>
</template>

<style scoped>
.db-state {
  margin-top: 14px;
  color: var(--color-muted);
  font-size: 13px;
}
</style>
