# 项目状态

> 更新日期：2026-12-25  
> 当前里程碑：M1 第一阶段工程与数据库  
> 应用工程：已初始化，本地检查通过  
> 阶段进度：第一阶段主体完成；CI 等待远程 Runner 验证

## 当前结论

需求与规划已完成首轮通读。V4.3 需求内容完整，作为产品基线；第一阶段按原始进度表口径启动，Q-001、Q-002 已解决。

## 已完成

| 事项 | 结果 | 证据或位置 |
| --- | --- | --- |
| 阅读需求 | 通读 V4.3 全部十五章，识别功能范围、优先级、安全约束、逻辑表结构与验收标准 | [需求源文件](requirements/AI智能备忘录开发需求v4.3.md) |
| 阅读规划 | 通读原始七阶段进度表，核对每阶段任务与状态 | [开发进度快照](planning/DEVELOPMENT_PROGRESS.md) |
| 建立文档目录 | 需求、规划、交付物、协作规范分目录维护 | `docs/`、`README.md` |
| 创建需求 Word 评审稿 | 18 页，含封面、自动目录、页眉页脚、原生表格、代码图与界面示意；用本机 Word 刷新目录并导出校样，已逐页检查 | [需求 Word 版](deliverables/AI智能备忘录产品需求与技术实施方案V4.3.docx) |
| 建立可重复生成脚本 | 从受控 Markdown 源生成 Word；排版校验中发现的问题已修正并重新生成最终稿 | `scripts/docs/build_docx.py` |
| 建立项目文档骨架 | 补充项目状态、架构基线、待确认决策、变更日志和协作规范 | `docs/` |
| 初始化应用工程 | Vue 3 + TypeScript + Vite + Capacitor 7，Capacitor core/android/cli 同版本，生成 Android 原生工程 | `package.json`、`android/` |
| 建立数据库地基 | 12 张核心表、外键与唯一约束、索引、版本化迁移；Node 端用 sql.js 验证 DDL 与提醒唯一约束 | `src/database/` |
| 封装 Repository 与 Service | 驱动抽象、原生/内存驱动、基础仓库、MemoService 写入通道与 Category/Reminder 契约 | `src/database/`、`src/services/` |
| 搭建导航外壳 | Pinia、Vue Router 四入口底部导航与四个占位页面 | `src/router/`、`src/views/` |
| 配置 CI/CD | 仅签名 Release 构建；独立工作流生成 JKS 与四个值，用户手动填入 Actions Secrets | `.github/workflows/android-build.yml`、`.github/workflows/generate-keystore.yml` |

## 进行中

| 事项 | 状态 | 说明 |
| --- | --- | --- |
| 规划基线对齐 | [x] 完成 | Q-001：已按用户指示采用原始进度表口径启动第一阶段 |
| 第一阶段数据模型定稿 | [x] 完成 | Q-002：一次建立 12 张表，备注独立列，重复规则只在提醒表 |
| Word 稿长期维护 | [/] 持续 | 需求修改后重跑脚本并用 Word 刷新目录；不手改 DOCX |
| CI 远程验证 | [/] 进行中 | 工作流已改为 Release 单版本；需生成密钥并手动配置四个 Secrets 后，在 Runner 上验证 |

## 尚未开始

剩余六个阶段尚未开始：备忘录业务、AI 引擎、配置与对话 UI、智能分类、Android 原生提醒、备份与体验打磨。本阶段已把后续阶段所需的工程边界、数据地基和 CI 骨架建立完成。

## 已记录的跨阶段问题

以下问题不阻塞第一阶段，但必须在对应能力实现前确认：

- Q-003：`rule_score` 在 P0 阶段的确定算法。
- Q-004：中置信度分类的呈现与落库行为。
- Q-005：提示词版本的“归档”与“永不归档”边界。
- Q-006：已解决。改为个人使用只出 Release；密钥由工作流生成并下载，手动粘贴到仓库 Secrets。

## 环境事实与验证边界

- 当前工作区为 Windows PowerShell，Node.js `v20.11.0`、npm `10.2.4`、Python `3.14.6` 可用。
- 当前会话未发现可用的 `java`、`adb`、`gradle` 命令，且 `ANDROID_HOME`、`ANDROID_SDK_ROOT`、`JAVA_HOME` 未设置。本地 Android 构建与真机验收尚未具备条件。
- `npm run typecheck`、`npm test`（3 个用例）、`npm run build` 已通过；`npx cap add android` 与 `npx cap sync android` 已成功。
- 本机 Microsoft Word 已用于 DOCX 目录刷新与 PDF 校样；未在独立的 LibreOffice 中重复渲染。
- 没有创建、修改或验证任何 APK；本阶段没有应用功能可供运行验证。

## 下一步

1. 在 GitHub 运行 generate-keystore 工作流，下载 Artifact 并把四个值填到 Actions Secrets，再推送 `main`，在 Runner 上验证签名 Release APK。
2. 进入第二阶段：备忘录首页统计、分类导航、列表与手动增删改查、搜索和分类管理。
