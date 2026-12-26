# 需求校验与追踪

> 更新日期：2026-12-26
> 基准：V4.3《AI 智能备忘录 APP — 产品需求与技术实施方案》
> 说明：本表记录需求到实现位置的映射；实际构建、真机与真实账号验收状态以 [项目状态](PROJECT_STATUS.md) 为准。

本表把 V4.3 的 P0/P1/P2 能力与当前实现逐项对应。代码开发已完成，并已按用户后续要求加入便签、统计、回收站、语音新建与 NaviX 风格视觉优化；剩余工作为 GitHub Actions 构建和用户手动验收。

技术工具链按用户 2026-12-26 的最新指示整体升级，覆盖 V4.3 原文中的 Node 20 / JDK 21 / SDK 35 立项数值：当前为 Node.js 24 LTS、npm 12.2.3、JDK 25、Android SDK 37、Gradle 9.8.2、AGP 9.4.1、Capacitor 9.2.1、Vite 8.4.6、Vue Router 5.7.7、Pinia 4.1.1、TypeScript 6.0.3 与 Vitest 5.1.2。

| 需求章节 | 核心要求 | 实现位置 | 状态 |
| --- | --- | --- | --- |
| 1 产品定位 | 本地优先、AI 驱动、自然语言、智能分类、定时提醒 | README、`src/database`、`src/ai` | 已实现 |
| 2 技术架构 | Vue3 + TS + Vite + Capacitor + SQLite，Service 唯一写入通道 | `src/services`、`src/database` | 已实现 |
| 2.3 安全 | HTTPS、域名白名单、密钥隔离、零直连数据库 | `aiClient.ts`、`secretStore.ts`、`SecureStoragePlugin.java` | 已实现，HTTPS 与白名单待真机复核 |
| 3 页面导航 | 四入口底部导航；备忘录 / AI 助手 / 闹钟 / 便签，头像进入设置 | `BottomNav.vue`、`TopBar.vue`、`SettingsView.vue`、`NotesView.vue` | 已按用户新版改版实现 |
| 3 / 6 体验细节 | 参照 NaviX 统一玻璃主题、紧凑删除确认、AI 对话独立滚动与弹性输入栏、底部导航安全区 | `styles/main.css`、`ConfirmDialog.vue`、`AssistantView.vue`、各列表视图 | 已实现并推送，待云端构建与真机验收 |
| 4 备忘录 | 统计、分类筛选、搜索、列表、详情、手动 CRUD | `memoService.ts`、`MemoHomeView.vue`、`MemoEditorView.vue` | 已实现 |
| 4.2 编辑 | 标题必填、分类、日期、优先级、备注，按 id 定位只改明确字段 | `memoService.ts` | 已实现 |
| 4.3 TimeParser | 模型不直接算时间戳，APP 端换算并保存时区；工具调用传递显式 `context.now` | `timeParser.ts`、`agentRuntime.ts`、`toolExecutor.ts`、`tests/phase3.spec.ts` | 已实现并修复跨午夜时钟漂移 |
| 5 智能分类 | 三路加权、阈值可配、三按钮确认、持久化倒计时 | `classificationService.ts`、`ClassificationCard.vue` | 已实现；Q-003、Q-004 已解决 |
| 6 Agent 与对话 | 意图/工具调用、流式、停止、复制、路由、6 个预设智能体 | `src/ai`、`AssistantView.vue` | 已实现 |
| 6.3 模型管理 | 多模型、连接测试、参数优先级、默认模型、删除清理密钥 | `modelService.ts`、`ModelManager.vue` | 已实现 |
| 6.4 预设智能体 | 6 个内置智能体，兜底不可停用/删除 | `agentService.ts` | 已实现 |
| 7 提示词 | 1:1 维护、动态变量、版本归档、恢复默认、预览 | `promptService.ts`、`PromptEditor.vue` | 已实现；归档按 Q-005 保留并标记 |
| 8 原生提醒 | 1:1 提醒、通知与精确闹钟、重启/时区恢复 | `reminderService.ts`、`NativeReminderPlugin.java`、`ReminderRescheduleReceiver.java` | 已实现，真机验证待做 |
| 8.2 注册流程 | 先保存备忘录再注册，失败不丢事项 | `reminderService.ts`、`MemoEditorView.vue` | 已实现 |
| 9 操作日志与撤销 | 最近一次/同批次，窗口内原子回滚 | `operationService.ts` | 已实现，具体真机副作用由用户验收 |
| 10 数据库 | 12 张核心表及后续扩展，外键/唯一约束、版本化迁移 v1-v8 | `migrations.ts` | 已实现，迁移测试覆盖基线与约束 |
| 11 备份/WebDAV | JSON 备份、版本与完整性校验、PBKDF2+AES-256-GCM 加密恢复、WebDAV 基础与冲突比较 | `backupService.ts`、`webdavService.ts` | 已实现，真实账号联调由用户完成 |
| 12 CI/CD | Node24 / npm12 / JDK25 / SDK37，Gradle 9.8.2 / AGP 9.4.1 / Capacitor 9.2.1；Actions 升级到 Node24 兼容稳定版，Release 固定签名 | `.github/workflows/android-build.yml`、`.github/workflows/generate-keystore.yml`、`android/`、`package.json` | 已完成升级，前端检查通过；Android Runner 结果由用户确认 |
| 13 验收 | 基础功能、分类确认、AI、时间提醒、构建 | `tests/` | 升级后 npm12 全新 `npm ci`、类型检查、7 个文件 28 个用例及 Vite8 构建通过；Android 真机与云端结果由用户确认 |

## 校验结论

功能与视觉代码已完成，最新修复已经推送。尚未由当前开发会话完成的验证：

- GitHub Actions 对升级后提交的 npm12 安装、类型检查、28 个测试、Vite8 Web 构建和 Gradle9/AGP9 签名 Release 构建结果。
- 用户手动真机验收：通知、精确闹钟、开机恢复、语音、动态图标、签名升级安装。
- 用户使用真实账号验证 OpenAI 兼容模型与 WebDAV。

上述验收由用户执行，不因文档更新而视为已通过。
