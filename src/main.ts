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
import { useUpdateStore } from '@/stores/update';
import { consumeBack } from '@/utils/backHandler';
import { hasInAppHistory, shouldExitAfterSecondBack } from '@/utils/backNavigation';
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
  let lastExitPromptAt = 0;
  router.afterEach(() => {
    lastExitPromptAt = 0;
    useUiStore(pinia).hideExitHint();
  });
  void CapacitorApp.addListener('backButton', () => {
    const ui = useUiStore(pinia);
    if (ui.confirmVisible) { lastExitPromptAt = 0; ui.hideExitHint(); ui.resolveConfirm(false); return; }
    if (consumeBack()) { lastExitPromptAt = 0; ui.hideExitHint(); return; }
    const route = router.currentRoute.value;
    const name = String(route.name ?? '');
    if (name === 'memo') {
      const now = Date.now();
      if (shouldExitAfterSecondBack(lastExitPromptAt, now)) {
        lastExitPromptAt = 0;
        ui.hideExitHint();
        void CapacitorApp.exitApp();
      } else {
        lastExitPromptAt = now;
        ui.showExitHint('再按一次返回键退出 AI-Memo');
      }
      return;
    }
    lastExitPromptAt = 0;
    ui.hideExitHint();
    // 应用内优先沿真实页面栈返回一格；深层直达没有历史时才回落到对应父页面。
    if (hasInAppHistory(window.history.state)) {
      router.back();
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
    if (name === 'note-detail') {
      void router.replace({ name: 'notes' });
      return;
    }
    // 冷启动直达无历史的页签或新增页时，才回到默认主界面。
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
    if (Capacitor.isNativePlatform()) void useUpdateStore(pinia).checkMajorUpdateOnLaunch();
    // 远程提示词在后台静默同步；失败只记录状态，始终保留本地/上次成功版本兜底。
    void services.promptRemote.syncOnOpen();
    void services.backupAutomation.start().catch((error) => console.warn('自动备份调度启动失败', error));
    if (Capacitor.isNativePlatform()) {
      // Android 强制停止会清除 AlarmManager 任务但保留 SharedPreferences；冷启动时后台恢复，不阻塞界面。
      void reminderBridge.rescheduleStored().catch((error) => console.warn('恢复系统闹钟失败', error));
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          if (Capacitor.isNativePlatform()) void useUpdateStore(pinia).checkMajorUpdateOnLaunch();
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
