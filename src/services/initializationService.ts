import type { SqliteDriver } from '@/database';
import { DEFAULT_APP_ICON_STYLE } from '@/constants/appIcons';
import { iconBridge } from '@/native/iconBridge';
import { reminderBridge } from '@/native/reminderBridge';
import { removeSecret } from '@/security';
import { CATEGORY_FILTER_STORAGE_KEY } from '@/stores/app';
import { resetStoredPreferences } from '@/stores/preferences';
import { DefaultAgentService } from './agentService';
import { DATA_TABLES } from './backupService';
import { MODEL_API_KEY_SECRET_PREFIX } from './modelService';
import { WEBDAV_PASSWORD_SECRET_KEY } from './webdavService';

function removeBrowserSetting(key: string): void {
  if (typeof localStorage === 'undefined') return;
  try { localStorage.removeItem(key); } catch { /* 当前会话仍会由对应 store 恢复默认值 */ }
}

/** 将配置与业务数据分块恢复初始状态；破坏性操作由界面完成倒计时确认后再调用。 */
export class DefaultInitializationService {
  constructor(private readonly driver: SqliteDriver) {}

  /** 清除模型密钥与全部设置、智能体自定义配置和桌面图标；业务数据保持不变。 */
  async initializeConfig(): Promise<void> {
    const modelRows = await this.driver.query<{ id: string }>('SELECT id FROM ai_models');
    await removeSecret(WEBDAV_PASSWORD_SECRET_KEY);
    for (const model of modelRows) {
      await removeSecret(`${MODEL_API_KEY_SECRET_PREFIX}${model.id}`);
    }

    const now = Date.now();
    await this.driver.transaction(async (executor) => {
      // 对话快照与业务历史保留；模型、密钥、自定义提示词和绑定关系属于配置。
      await executor.execute('DELETE FROM ai_prompt_versions');
      await executor.execute(
        `UPDATE ai_prompts SET custom_prompt = NULL, active_version_id = NULL, is_customized = 0, updated_at = ?`,
        [now],
      );
      await executor.execute(
        `UPDATE ai_agents SET model_id = NULL, temperature = NULL, max_tokens = NULL, timeout = NULL, updated_at = ?`,
        [now],
      );
      await executor.execute('DELETE FROM ai_models');
      await executor.execute('DELETE FROM app_settings');
    });

    await new DefaultAgentService(this.driver).ensureBuiltinAgents();
    resetStoredPreferences(true);
    removeBrowserSetting(CATEGORY_FILTER_STORAGE_KEY);
    await iconBridge.setIcon(DEFAULT_APP_ICON_STYLE);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('aimemo:config-changed'));
  }

  /** 先取消系统闹钟，再清空全部业务数据；配置、模型、密钥与 APP 图标保持不变。 */
  async initializeData(): Promise<void> {
    const reminders = await this.driver.query<{ id: string }>('SELECT id FROM reminder');
    for (const reminder of reminders) {
      try {
        await reminderBridge.cancel(reminder.id);
      } catch {
        throw new Error('部分系统闹钟取消失败，数据尚未清空。请稍后重试。');
      }
    }

    await this.driver.transaction(async (executor) => {
      for (const table of [...DATA_TABLES].reverse()) {
        await executor.execute(`DELETE FROM ${table}`);
      }
    });

    try { await reminderBridge.clearTriggered(); } catch { /* 空业务库下的旧回传 ID 会被下次同步忽略并清理 */ }
    removeBrowserSetting(CATEGORY_FILTER_STORAGE_KEY);
  }
}
