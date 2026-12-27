import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import App from './App.vue';
import router from './router';
import { DatabaseManager } from '@/database';
import { createServices } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { useAppStore } from '@/stores/app';
import { usePreferencesStore } from '@/stores/preferences';
import { useUiStore } from '@/stores/ui';
import { consumeBack } from '@/utils/backHandler';
import { iconBridge } from '@/native/iconBridge';
import { reminderBridge } from '@/native/reminderBridge';
import './styles/main.css';

const app = createApp(App);
const pinia = createPinia();
app.use(pinia);
app.use(router);
usePreferencesStore(pinia).apply();
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
  usePreferencesStore(pinia).apply();
});

function setupBackNavigation() {
  if (!Capacitor.isNativePlatform()) return;
  void CapacitorApp.addListener('backButton', () => {
    const ui = useUiStore(pinia);
    if (ui.confirmVisible) { ui.resolveConfirm(false); return; }
    if (consumeBack()) return;
    const route = router.currentRoute.value;
    const name = String(route.name ?? '');
    if (name === 'memo') {
      void CapacitorApp.exitApp();
      return;
    }
    if (name === 'memo-detail') {
      void router.replace({ name: 'memo' });
      return;
    }
    if (name === 'memo-edit' && typeof route.params.id === 'string') {
      void router.replace({ name: 'memo-detail', params: { id: route.params.id } });
      return;
    }
    // 其它页签、备忘录新增页、设置根页都向备忘录主页收拢
    void router.replace({ name: 'memo' });
  });
}

async function bootstrap(): Promise<void> {
  const appStore = useAppStore(pinia);
  try {
    const driver = await DatabaseManager.createDriver();
    const database = await DatabaseManager.open(driver);
    const services = createServices(database.getDriver(), { trackBackupChanges: true });
    await services.agents.ensureBuiltinAgents();
    setServiceRegistry(services);
    appStore.setDatabaseReady(true);
    // 远程提示词在后台静默同步；失败只记录状态，始终保留本地/上次成功版本兜底。
    void services.promptRemote.syncOnOpen();
    void services.backupAutomation.start().catch((error) => console.warn('自动备份调度启动失败', error));
    if (Capacitor.isNativePlatform()) {
      // Android 强制停止会清除 AlarmManager 任务但保留 SharedPreferences；冷启动时后台恢复，不阻塞界面。
      void reminderBridge.rescheduleStored().catch((error) => console.warn('恢复系统闹钟失败', error));
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          void services.promptRemote.syncOnOpen();
          void services.backupAutomation.handleResume().catch((error) => console.warn('自动备份补做失败', error));
        }
      });
    }
  } catch (error) {
    console.error('数据库初始化失败', error);
    appStore.setDatabaseError(error instanceof Error ? error.message : '数据库初始化失败');
  }
  setupBackNavigation();
  void iconBridge.syncNative().catch(() => undefined);
  app.mount('#app');
}

void bootstrap();
