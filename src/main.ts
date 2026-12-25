import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import { DatabaseManager } from '@/database';
import { createServices } from '@/services';
import { setServiceRegistry } from '@/services/runtime';
import { useAppStore } from '@/stores/app';
import { usePreferencesStore } from '@/stores/preferences';
import './styles/main.css';

const app = createApp(App);
const pinia = createPinia();
app.use(pinia);
app.use(router);

usePreferencesStore(pinia).apply();

async function bootstrap(): Promise<void> {
  const appStore = useAppStore(pinia);
  try {
    const driver = await DatabaseManager.createDriver();
    const database = await DatabaseManager.open(driver);
    const services = createServices(database.getDriver());
    await services.agents.ensureBuiltinAgents();
    setServiceRegistry(services);
    appStore.setDatabaseReady(true);
  } catch (error) {
    console.error('数据库初始化失败', error);
    appStore.setDatabaseError(error instanceof Error ? error.message : '数据库初始化失败');
  }
  app.mount('#app');
}

void bootstrap();