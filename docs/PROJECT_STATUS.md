# 项目状态

> 更新日期：2026-12-25
> 当前里程碑：M3 第三阶段内置 AI Agent 核心引擎
> 应用工程：已初始化，本地检查通过
> 阶段进度：第三阶段已完成；第一阶段 CI 待远程 Runner 验证

## 当前结论

第三阶段完成了 AI 引擎核心：OpenAI 兼容客户端、工具注册与执行、运行时与路由、时间解析、提示词管理，以及 Android Keystore 安全存储插件。这些模块为第四阶段的 AI 配置页和对话界面提供了可测试的引擎底座。浏览器与 Android 仍共用同一套 SQLite 数据访问。

## 已完成

| 事项 | 结果 | 证据或位置 |
| --- | --- | --- |
| 需求与规划 | 通读 V4.3，建立文档体系，完成第一、二阶段 | `docs/requirements/`、`docs/planning/` |
| 工程骨架 | Vue 3 + TypeScript + Vite + Capacitor 7，四入口导航 | `package.json`、`src/router/` |
| 数据库地基 | 12 张核心表、v1/v2 版本化迁移，原生与浏览器 SQLite 驱动 | `src/database/` |
| 备忘录与分类 | 统计、搜索、CRUD、分类筛选与管理，删除不级联提醒 | `src/services/`、`src/views/` |
| AIClient | 流式输出、非流式降级、JSON 容错修复、超时控制、最大工具循环 | `src/ai/aiClient.ts` |
| ToolRegistry | 11 个工具的 Schema、权限白名单与风险等级 | `src/ai/tools/toolDefinitions.ts`、`toolRegistry.ts` |
| ToolExecutor | 备忘录增删改查、完成/重开、分类调整与内部日程查询；高风险操作要求确认 | `src/ai/tools/toolExecutor.ts` |
| AgentRuntime | 多轮工具调用闭环、确认中断、最大迭代限制 | `src/ai/agentRuntime.ts` |
| AgentRouter | 关键词规则路由与兜底智能体保护 | `src/ai/agentRouter.ts` |
| TimeParser | 结构化日期/时间解析、时区换算、模糊与过期时间拦截 | `src/ai/timeParser.ts` |
| PromptManager | 只读安全层、通用层、可编辑提示词、白名单动态变量与模板校验 | `src/ai/promptManager.ts` |
| 安全存储 | Android Keystore AES/GCM 本地插件，API Key 不落 Pinia/日志；浏览器用开发回退 | `src/security/`、`SecureStoragePlugin.java` |

## 进行中

| 事项 | 状态 | 说明 |
| --- | --- | --- |
| Word 稿长期维护 | [/] 持续 | 需求修改后重跑脚本并刷新目录 |
| CI 远程验证 | [/] 进行中 | Release 构建与签名需在 GitHub Runner 上验证 |

## 尚未开始

剩余四个阶段尚未开始：AI 配置页与预设智能体及对话 UI、智能分类、Android 原生提醒、备份与体验打磨。第三阶段已提供工具调用底座，但还没有模型配置界面、历史会话持久化 UI 和流式对话页面。

## 待确认决策

- Q-003：`rule_score` 在 P0 阶段的确定算法。
- Q-004：中置信度分类的呈现与落库行为。
- Q-005：提示词版本的“归档”与“永不归档”边界。

Q-007 已按推荐处理：`query_calendar` 只查询 APP 内备忘录与提醒，不接入系统或第三方日历。

## 环境事实与验证边界

- 当前环境无 JDK、Android SDK，未执行 Gradle 构建或真机验收。
- `npm run typecheck` 通过；`npm test` 13 个用例通过；`npm run build` 通过；`npx cap sync android` 通过。
- 安全存储的原生 Java 插件已写入 Android 工程并同步，但尚未在真机上验证密钥加密与读写。
- `query_calendar` 目前返回所有已排程的活动备忘录，尚未按日期参数做窗口过滤；精确窗口在对话 UI 阶段补齐。

## 下一步

1. 进入第四阶段前，先确认模型配置与预设智能体的字段、参数优先级及 6 个智能体的默认提示词细节。
2. 第四阶段实现大模型管理、智能体管理、提示词管理、AI 助手多轮对话界面与高风险操作确认卡片。
3. 后续改动继续按用户指示执行 Git 提交与推送。
