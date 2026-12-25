# 需求校验与追踪

> 更新日期：2026-12-25  
> 基准：V4.3《AI 智能备忘录 APP — 产品需求与技术实施方案》

本表把 V4.3 的 P0 能力与当前实现逐项对应。P0 主体已完成；P1 已实现语音、外观、导航、权限自检、备份、首次引导；P2 中 WebDAV 已有基础实现，动态图标与多设备冲突策略尚未落地。

| 需求章节 | 核心要求 | 实现位置 | 状态 |
| --- | --- | --- | --- |
| 1 产品定位 | 本地优先、AI 驱动、自然语言、智能分类、定时提醒 | README、`src/database`、`src/ai` | 已实现 |
| 2 技术架构 | Vue3 + TS + Vite + Capacitor + SQLite，Service 唯一写入通道 | `src/services`、`src/database` | 已实现 |
| 2.3 安全 | HTTPS、域名白名单、密钥隔离、零直连数据库 | `aiClient.ts`、`secretStore.ts`、`SecureStoragePlugin.java` | 已实现，HTTPS 与白名单待真机复核 |
| 3 页面导航 | 四入口底部导航，至少保留一个入口 | `BottomNav.vue`、`preferences.ts` | 已实现 |
| 4 备忘录 | 统计、分类筛选、搜索、列表、详情、手动 CRUD | `memoService.ts`、`MemoHomeView.vue`、`MemoEditorView.vue` | 已实现 |
| 4.2 编辑 | 标题必填、分类、日期、优先级、备注，按 id 定位只改明确字段 | `memoService.ts` | 已实现 |
| 4.3 TimeParser | 模型不直接算时间戳，APP 端换算并保存时区 | `timeParser.ts` | 已实现 |
| 5 智能分类 | 三路加权、阈值可配、三按钮确认、持久化倒计时 | `classificationService.ts`、`ClassificationCard.vue` | 已实现 |
| 6 Agent 与对话 | 意图/工具调用、流式、停止、复制、路由、6 个预设智能体 | `src/ai`、`AssistantView.vue` | 已实现 |
| 6.3 模型管理 | 多模型、连接测试、参数优先级、默认模型、删除清理密钥 | `modelService.ts`、`ModelManager.vue` | 已实现 |
| 6.4 预设智能体 | 6 个内置智能体，兜底不可停用/删除 | `agentService.ts` | 已实现 |
| 7 提示词 | 1:1 维护、动态变量、版本归档、恢复默认、预览 | `promptService.ts`、`PromptEditor.vue` | 已实现，归档裁剪策略 Q-005 待确认 |
| 8 原生提醒 | 1:1 提醒、通知与精确闹钟、重启/时区恢复 | `reminderService.ts`、`NativeReminderPlugin.java`、`ReminderRescheduleReceiver.java` | 已实现，真机验证待做 |
| 8.2 注册流程 | 先保存备忘录再注册，失败不丢事项 | `reminderService.ts`、`MemoEditorView.vue` | 已实现 |
| 9 操作日志与撤销 | 最近一次/同批次，窗口内原子回滚 | `operationService.ts` | 已实现，撤销删除暂不恢复提醒 |
| 10 数据库 | 12 张核心表、外键/唯一约束、版本化迁移 | `migrations.ts` | 已实现 |
| 11 备份/WebDAV | JSON 备份含版本校验与 SHA-256，WebDAV 同步 | `backupService.ts`、`webdavService.ts` | 备份完整；WebDAV 基础，加密备份待补 |
| 12 CI/CD | Node20/JDK21/SDK35，Release 固定签名 | `.github/workflows/android-build.yml` | 工作流已实现，Runner 验证待做 |
| 13 验收 | 基础功能、分类确认、AI、时间提醒、构建 | `tests/` | 本地 22 用例通过，真机异常测试待做 |

## 校验结论

P0 全部落地；P1 主体落地；P2 中 WebDAV 已有最小可用能力。尚未完成且不阻塞发布的事项：

- 动态图标切换。
- WebDAV 多设备冲突策略。
- 加密备份（AES-256-GCM）。
- Android 真机异常测试、签名升级安装验证。
- Q-005 提示词版本归档策略。

上述事项已在 [项目状态](PROJECT_STATUS.md) 与 [开发进度](planning/DEVELOPMENT_PROGRESS.md) 中标注。