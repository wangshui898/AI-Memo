# 项目状态

> 更新日期：2026-12-25
> 当前里程碑：M2 第二阶段备忘录与分类基础业务
> 应用工程：已初始化，本地检查通过
> 阶段进度：第二阶段已完成；第一阶段主体完成，CI 等待远程 Runner 验证

## 当前结论

第一、二阶段主体开发已经落地。第二阶段实现了备忘录和分类基础业务，所有业务读写仍经 Service 层进入 SQLite。浏览器开发预览使用 SQLite WASM 并在本地持久化，Android 使用 Capacitor SQLite 原生驱动。

## 已完成

| 事项 | 结果 | 证据或位置 |
| --- | --- | --- |
| 阅读需求 | 通读 V4.3 全部十五章，识别功能范围、优先级、安全约束、逻辑表结构与验收标准 | [需求源文件](requirements/AI智能备忘录开发需求v4.3.md) |
| 阅读规划 | 通读原始七阶段进度表，核对每阶段任务与状态 | [开发进度快照](planning/DEVELOPMENT_PROGRESS.md) |
| 建立文档目录 | 需求、规划、交付物、协作规范分目录维护 | `docs/`、`README.md` |
| 创建需求 Word 评审稿 | 18 页，含封面、自动目录、页眉页脚、原生表格与代码图，已用 Word 刷新并逐页检查 | [需求 Word 版](deliverables/AI智能备忘录产品需求与技术实施方案V4.3.docx) |
| 初始化应用工程 | Vue 3 + TypeScript + Vite + Capacitor 7，生成 Android 原生工程 | `package.json`、`android/` |
| 搭建导航外壳 | Pinia、Vue Router 四入口底部导航与四个主导航入口 | `src/router/`、`src/components/BottomNav.vue` |
| 建立数据库地基 | 12 张核心表、外键/唯一约束、索引与版本化迁移；v2 修正分类建议删除行为 | `src/database/migrations.ts` |
| 封装数据访问 | 原生 Capacitor SQLite、浏览器 SQLite WASM 与测试驱动；Repository 与 Service 写入通道 | `src/database/`、`src/services/` |
| 备忘录首页 | 全局四项统计、分类横向筛选、未分类筛选、实时搜索与列表卡片 | `src/views/MemoHomeView.vue` |
| 备忘录管理 | 详情、手动新增/编辑、删除确认、完成与重新打开 | `MemoDetailView.vue`、`MemoEditorView.vue`、`src/services/memoService.ts` |
| 分类管理 | 增删改、启停、排序、图标颜色、关键词描述；删除时转为未分类或转移至其他分类 | `src/services/categoryService.ts`、`src/components/CategoryManager.vue` |
| 配置 CI/CD | 仅签名 Release 构建；独立工作流生成 JKS 与四个值，用户手动填入 Actions Secrets | `.github/workflows/android-build.yml`、`.github/workflows/generate-keystore.yml` |

## 进行中

| 事项 | 状态 | 说明 |
| --- | --- | --- |
| Word 稿长期维护 | [/] 持续 | 需求修改后重跑脚本并用 Word 刷新目录；不手改 DOCX |
| CI 远程验证 | [/] 进行中 | 已改为 Release 单版本；需在 GitHub 配置生成的四个签名值并验证 Runner 构建 |

## 尚未开始

剩余五个阶段尚未开始：AI 引擎、配置与对话 UI、智能分类、Android 原生提醒、备份与体验打磨。备忘录编辑页当前先保存计划时间；原生提醒、重复规则与提醒确认属于后续阶段。

## 待确认决策

以下问题不阻塞第二阶段，但应在对应能力实现前确认：

- Q-003：`rule_score` 在 P0 阶段的确定算法。
- Q-004：中置信度分类的呈现与落库行为。
- Q-005：提示词版本的“归档”与“永不归档”边界。
- Q-007：`query_calendar` 是否只查询 APP 内备忘录与提醒。

## 环境事实与验证边界

- 当前工作区为 Windows PowerShell，Node.js `v20.11.0`、npm `10.2.4`、Python `3.14.6` 可用。
- 当前会话未发现可用的 `java`、`adb`、`gradle` 命令，且 `ANDROID_HOME`、`ANDROID_SDK_ROOT`、`JAVA_HOME` 未设置。本地 Android 构建与真机验收尚未具备条件。
- `npm run typecheck`、`npm test`（7 个用例）、`npm run build` 已通过；`npx cap sync android` 已成功。
- 测试覆盖迁移与约束、分类排序/转移/删除、备忘录统计/搜索/编辑校验、浏览器 SQLite 关闭后重开持久化。
- 尚未产出 APK，也尚未在 Android 真机上做第二阶段交互验收。

## 下一步

1. 用户验收第二阶段的首页、新增/编辑/详情、搜索与分类管理交互。
2. 进入第三阶段前确认 Q-003、Q-004、Q-007 等与智能分类和日历工具相关的决策。
3. 后续改动按用户要求：只有用户明确说“提交”或“推送”时才执行 Git 写操作。
