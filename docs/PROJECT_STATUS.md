# 项目状态

> 更新日期：2026-12-25
> 当前里程碑：M4 第四阶段 AI 配置页、预设智能体与对话 UI
> 应用工程：已初始化，本地检查通过
> 阶段进度：第四阶段已完成；第一阶段 CI 待远程 Runner 验证

## 当前结论

第四阶段完成了大模型管理、智能体管理、提示词管理和 AI 助手多轮对话界面。6 个预设智能体会在应用启动时自动写入数据库，API Key 只写入 Android Keystore 安全存储；对话走 OpenAI 兼容流式接口，遇到删除等高风险工具会停下展示确认卡片。浏览器开发环境使用同一个 SQLite WASM 引擎，数据可跨刷新保留。

## 已完成

| 事项 | 结果 | 证据或位置 |
| --- | --- | --- |
| 需求与文档 | V4.3 基线、阶段进度、架构、状态与变更日志 | `docs/` |
| 工程与数据地基 | Vue 3 + TS + Vite + Capacitor 7，SQLite v1/v2 迁移，原生/浏览器驱动 | `src/database/` |
| 备忘录与分类 | 统计、搜索、CRUD、分类管理与删除转移 | `src/services/`、`src/views/` |
| AI 核心引擎 | AIClient、ToolRegistry/Executor、AgentRuntime/Router、TimeParser、PromptManager | `src/ai/` |
| 安全存储 | Android Keystore AES/GCM 本地插件与浏览器开发回退 | `src/security/`、`SecureStoragePlugin.java` |
| 大模型管理 | 模型增删改、连接测试、默认模型、启停、API Key 安全存储 | `src/services/modelService.ts`、`ModelManager.vue` |
| 智能体管理 | 6 个内置智能体初始化、自定义智能体新建/编辑/克隆/软删除、工具权限 | `src/services/agentService.ts`、`AgentManager.vue` |
| 提示词管理 | 自定义提示词保存新版本、恢复默认、历史版本与最终提示词预览 | `src/services/promptService.ts`、`PromptEditor.vue` |
| AI 助手 | 多轮对话、流式输出、停止生成、复制回复、路由状态、风险确认卡片 | `AssistantView.vue`、`src/stores/assistant.ts` |
| 会话持久化 | 会话与消息写入 SQLite，保留智能体/模型/提示词快照 | `src/services/conversationService.ts` |

## 进行中

| 事项 | 状态 | 说明 |
| --- | --- | --- |
| Word 稿长期维护 | [/] 持续 | 需求修改后重跑脚本并刷新目录 |
| CI 远程验证 | [/] 进行中 | Release 构建与签名需在 GitHub Runner 验证 |
| 对话流式细节 | [/] 优化中 | 已支持文本流式与停止；部分兼容接口若流式不可用会自动降级非流式 |

## 尚未开始

剩余三个阶段尚未开始：智能分类、Android 原生提醒、备份与体验打磨。当前对话界面未实现历史会话列表和语音输入，这些留到后续体验阶段。

## 待确认决策

- Q-003：`rule_score` 在 P0 阶段的确定算法。
- Q-004：中置信度分类的呈现与落库行为。
- Q-005：提示词版本的“归档”与“永不归档”边界。

## 环境事实与验证边界

- 当前环境无 JDK、Android SDK，未执行 Gradle 构建或真机验收。
- `npm run typecheck` 通过；`npm test` 17 个用例通过；`npm run build` 通过；`npx cap sync android` 通过。
- 流式请求的实时分片、停止生成和确认卡片已通过类型检查和构建，尚未在真实模型服务上联调。
- 安全存储原生插件尚未在真机验证；`query_calendar` 的精确日期窗口过滤仍未实现。

## 下一步

1. 用户配置一个默认模型与 API Key 后，进行对话界面的人工验收。
2. 进入第五阶段前确认 Q-003、Q-004 的智能分类交互口径。
3. 后续改动继续按用户指示执行 Git 提交与推送。
