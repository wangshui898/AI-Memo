# 项目状态

> 更新日期：2026-12-25
> 当前里程碑：M5 第五阶段 AI 自动分类确认与撤销机制
> 应用工程：已初始化，本地检查通过
> 阶段进度：第五阶段已完成；第一阶段 CI 待远程 Runner 验证

## 当前结论

第五阶段完成了三路加权分类评分、持久化倒计时确认卡片和操作撤销。分类建议的权重与阈值从 `app_settings` 读取；倒计时以 `expires_at` 为准，不依赖页面定时器。最近一次可撤销操作（含同一批次）在窗口内可原子回滚。

## 已完成

| 事项 | 结果 | 证据或位置 |
| --- | --- | --- |
| 需求与文档 | V4.3 基线、阶段进度、架构、状态与变更日志 | `docs/` |
| 工程与数据地基 | Vue 3 + TS + Vite + Capacitor 7，SQLite v1/v2 迁移，原生/浏览器驱动 | `src/database/` |
| 备忘录与分类 | 统计、搜索、CRUD、分类管理与删除转移 | `src/services/`、`src/views/` |
| AI 核心引擎 | AIClient、ToolRegistry/Executor、AgentRuntime/Router、TimeParser、PromptManager | `src/ai/` |
| 安全存储 | Android Keystore AES/GCM 本地插件与浏览器开发回退 | `src/security/` |
| AI 配置与对话 | 模型/智能体/提示词管理与多轮对话 UI | `src/components/`、`src/views/AssistantView.vue` |
| 三路分类评分 | 关键词分、模型分、规则分按权重融合，阈值读设置 | `src/services/classificationService.ts` |
| 分类确认卡片 | 接受、修改、调整分类三按钮固定顺序，持久化倒计时自动接受 | `src/components/ClassificationCard.vue` |
| 操作撤销 | create/update/delete/complete/reopen 日志与窗口内原子回滚 | `src/services/operationService.ts` |
| 设置基线 | 分类权重、阈值、倒计时秒数与撤销窗口默认值 | `src/services/settingsService.ts` |

## 进行中

| 事项 | 状态 | 说明 |
| --- | --- | --- |
| Word 稿长期维护 | [/] 持续 | 需求修改后重跑脚本并刷新目录 |
| CI 远程验证 | [/] 进行中 | Release 构建与签名需在 GitHub Runner 验证 |
| 撤销与提醒联动 | [/] 优化中 | 撤销删除可恢复备忘录；原生提醒的恢复待提醒阶段补齐 |

## 尚未开始

剩余两个阶段尚未开始：Android 原生提醒与系统扩展、数据备份与体验打磨。分类评分目前基于词面匹配，P2 的历史偏好未接入。

## 待确认决策

- Q-005：提示词版本的“归档”与“永不归档”边界，进入提示词归档优化前确认。

## 环境事实与验证边界

- 当前环境无 JDK、Android SDK，未执行 Gradle 构建或真机验收。
- `npm run typecheck` 通过；`npm test` 20 个用例通过；`npm run build` 通过；Android 资产同步通过。
- 倒计时确认卡的后台恢复/重启续算逻辑已按 `expires_at` 实现，但尚未在真机上验证。
- 撤销删除当前恢复备忘录，不恢复已被级联删除的提醒配置；原生提醒恢复在后续阶段完成。

## 下一步

1. 用户验收 AI 创建后的分类确认卡和撤销行为。
2. 进入第六阶段 Android 原生提醒前，确认权限自检与精确闹钟的实现细节。
3. 后续改动继续按用户指示执行 Git 提交与推送。
