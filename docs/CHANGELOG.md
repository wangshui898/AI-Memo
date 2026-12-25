# 变更日志

本项目从文档基线开始记录。格式参考 Keep a Changelog；应用尚未发布，因此没有版本号。

## [未发布] - 2026-12-25

### 第六、七阶段与整体优化

- 新增原生提醒插件：通知、精确闹钟、权限自检、开机与时间/时区变化恢复接收器。
- 新增提醒服务：1:1 约束、调度、取消、状态同步；失败保留备忘录。
- 新增闹钟管理页和通知/精确闹钟/电池优化权限自检。
- 新增语音输入插件与助手页语音按钮，识别结果回填输入框。
- 新增 JSON 备份与恢复，含格式版本、数据库版本、导出时间和 SHA-256 校验。
- 新增 WebDAV 基础服务：配置、连接测试、上传、下载、列表与删除。
- 新增外观设置：浅色/深色/跟随系统、主题色、底部导航排序与隐藏。
- 新增首次启动三步引导。
- 完善备忘录编辑页的提醒开关与重复规则。
- 新增需求校验与追踪文档。

### 第六、七阶段验证

- `npm run typecheck` 通过；`npm test` 22 个用例通过；`npm run build` 与 Android 资产同步通过。
- 新增测试覆盖提醒调度/取消、备份导出/恢复与完整性校验。
- 原生插件与真机行为尚未验证；动态图标、加密备份、WebDAV 冲突策略仍待后续。
### 第五阶段：AI 自动分类确认与撤销机制

- 新增三路加权置信度融合：关键词分、模型分、规则分，权重与阈值从 `app_settings` 读取。
- 新增分类确认卡片：接受、修改、调整分类三按钮固定顺序，基于 `category_suggestions.expires_at` 的持久化倒计时。
- 高置信度创建 pending 建议；中低置信度保持未分类，不弹自动确认卡。
- AI 创建备忘录的工具调用会触发分类评估，并把建议卡片显示在 AI 助手页面。
- 新增操作日志与撤销：create/update/delete/complete/reopen 在窗口内原子回滚。
- 新增设置服务，提供分类权重、阈值、倒计时与撤销窗口默认值。

### 第五阶段验证

- `npm run typecheck` 通过；`npm test` 20 个用例通过；`npm run build` 与 Android 资产同步通过。
- 测试覆盖分类建议、过期自动接受、调整分类、中低置信度不入库，以及创建/更新/删除/完成撤销和撤销窗口过期。
### 第四阶段：AI 配置页、预设智能体与对话 UI

- 新增大模型管理：增删改、连接测试、默认模型、启停、API Key 安全存储。
- 新增智能体管理：6 个内置智能体自动初始化、自定义智能体新建/编辑/克隆/软删除、工具权限与参数跟随模型。
- 新增提示词管理：自定义保存新版本、恢复默认、历史版本列表、最终提示词预览和变量校验。
- 新增 AI 助手多轮对话：流式输出、停止生成、复制回复、路由状态条和高风险操作确认卡片。
- 新增会话与消息持久化：保存智能体、模型和提示词快照。
- 设置页按模型、智能体、分类三个页签组织。

### 第四阶段验证

- `npm run typecheck` 通过；`npm test` 17 个用例通过；`npm run build` 与 `npx cap sync android` 通过。
- 测试覆盖模型默认规则与密钥隔离、内置智能体初始化与兜底保护、自定义智能体克隆/软删除、提示词版本与变量拦截、会话与消息持久化。
- 流式接口、停止生成和确认卡片尚未在真实模型服务上联调。
### 第三阶段：内置 AI Agent 核心引擎

- 新增 OpenAI 兼容客户端：流式输出、非流式降级、JSON 容错修复、超时控制与 HTTPS Base URL 校验。
- 新增 11 个工具定义、ToolRegistry 权限白名单、ToolExecutor 执行器，高风险操作要求确认。
- 新增 AgentRuntime 多轮工具调用闭环与 AgentRouter 关键词路由，兜底全能助手受保护。
- 新增 TimeParser：结构化日期/时间转时间戳、时区保存、模糊与过期时间拦截。
- 新增 PromptManager：安全层、通用层、可编辑提示词、白名单动态变量、模板校验与 include 解析。
- 内置 6 个预设智能体提示词，并新增 Android Keystore AES/GCM 安全存储插件。
- `query_calendar` 按 Q-007-A 只查询 APP 内日程，不接入系统或第三方日历。

### 第三阶段验证

- `npm run typecheck` 通过；`npm test` 13 个用例通过；`npm run build` 与 `npx cap sync android` 通过。
- 测试覆盖关键词路由与兜底保护、工具调用创建备忘录、结构化时间转换、删除确认拦截、时间解析、提示词分层/变量校验、JSON 修复与 URL 校验。
- 安全存储原生 Java 插件尚未在真机验证；`query_calendar` 的精确日期窗口过滤留待对话 UI 阶段。
### 第二阶段：备忘录与分类基础业务

- 新增浏览器 SQLite WASM 驱动，执行同一套迁移并将数据持久化到 localStorage；Android 继续使用 Capacitor SQLite 原生驱动。
- 新增迁移 v2，使分类删除会清空历史分类建议的引用，同时保留提醒与备忘录。
- 扩展 MemoService：四项全局统计、按分类/未分类筛选、标题/正文/分类名实时搜索、分类联表信息、完成与重开及编辑校验。
- 新增 CategoryService：分类增删改、启停、顺序调整、名称去重、备忘录计数、删除时转为未分类或转移至其他分类。
- 完成备忘录首页、列表卡片、详情页、手动新增/编辑页与底部导航路由。
- 设置页新增分类管理：图标、颜色、描述、关键词、启停、上移/下移、删除方式选择弹窗。
- 分类选中状态持久化；删除当前选中分类或停用它时自动回到“全部”，无启用分类时隐藏分类导航。

### 第二阶段验证

- `npm run typecheck` 通过；`npm test` 7 个用例通过；`npm run build` 通过；`npx cap sync android` 成功。
- 测试覆盖 12 表迁移、提醒唯一约束、分类排序与转移、删除分类不级联提醒、全局统计不随筛选变化、中文/通配符搜索、编辑只更新显式字段，以及 SQLite WASM 重开持久化。
- 未在 Android 真机验收；本阶段不实现原生提醒、重复规则或提醒确认。
### 第一阶段工程

- 初始化 Vue 3 + TypeScript + Vite + Capacitor 工程，Capacitor core/android/cli 锁定 7.6.11，Vite 6.4.6 以匹配本机 Node 20.11。
- 生成 Android 原生工程，应用 ID 为 `top.wangshui898.aimemo`，compile/target SDK 35。
- 实现 SQLite 驱动抽象、Capacitor 原生驱动、开发用内存驱动，以及 12 张核心表的版本化迁移与索引。
- 实现基础 Repository、MemoService 写入通道，CategoryService 与 ReminderService 接口契约。
- 搭建 Pinia、Vue Router 四入口底部导航和备忘录、AI 助手、闹钟、设置四个占位页面。
- 新增 GitHub Actions：仅构建签名 Release；独立的 generate-keystore 工作流生成 JKS 和四个值供下载，用户手动填入仓库 Secrets。

### 验证

- `npm run typecheck` 通过；`npm test` 通过 3 个用例，覆盖 12 表迁移与提醒唯一约束；`npm run build` 通过。
- `npx cap add android` 与 `npx cap sync android` 成功。未在本地执行 Gradle 构建，因为当前环境缺少 JDK 与 Android SDK。
- GitHub Actions 工作流尚未在 Runner 上执行；签名 Release 需要先生成密钥或手动配置仓库签名信息。

### 文档基线

- 通读《AI 智能备忘录开发需求 v4.3》和原始七阶段进度表。
- 将需求源文件迁入 `docs/requirements/AI智能备忘录开发需求v4.3.md`，保留 V4.3 原文内容不变。
- 将规划源文件迁入 `docs/planning/DEVELOPMENT_PROGRESS.md`，保留原始任务与建议，并标注阶段路线待对齐。
- 新增根目录 `README.md`，提供产品基线、文档入口、当前里程碑与约束。
- 新增 `docs/AGENTS.md`、`docs/PROJECT_STATUS.md`、`docs/ARCHITECTURE.md`、`docs/OPEN_QUESTIONS.md`，区分已确认需求、推荐实现基线与待决事项。
- 建立需求 Word 评审稿生成脚本 `scripts/docs/build_docx.py`，其他工程文档保持 Markdown。
- 新增 `.gitignore`，隔离本地工具依赖、构建产物、签名材料与渲染校样。

### 交付物

- 新增 `docs/deliverables/AI智能备忘录产品需求与技术实施方案V4.3.docx`：原生 DOCX，含封面、可更新目录、页眉页脚，以及原生段落、列表和表格。
- 使用本机 Microsoft Word 刷新目录、字段和页码，导出 PDF 校样并逐页检查；最终为 18 页。校样修正了页脚对齐、元数据重复、代码块跨页、文字界面图、清单双项目符号、数据库字段断词与末尾空白页问题。
- 按用户澄清移除额外生成的规划 Word 副本；仅需求主文档保留 Word 评审稿，其余文档保持 Markdown。

### 验证

- `python -m py_compile scripts/docs/build_docx.py` 通过。
- 最终 DOCX 经 Microsoft Word 打开、更新目录/字段并导出 18 页 PDF，再以 120 DPI 逐页查看 PDF 渲染；封面无页眉页脚，正文页码、目录项、表格表头与分页正常。
- 未运行应用代码、数据库迁移或 Android 构建；仓库尚无应用实现。

### 待确认

- 记录 Q-001 至 Q-007，详见 `docs/OPEN_QUESTIONS.md`。Q-001 阶段路线与 Q-002 第一阶段数据基线阻塞开发；其余在进入相应能力前确认。
