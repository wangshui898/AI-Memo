# 架构基线

> 状态：功能开发与毛玻璃 UI 改版完成。新增便签表迁移 v3、语音优先微信式对话、横向提醒卡片、便签页与头像入口、普通横向条目设置页和可配置首页分类布局；构建与真机验收由 GitHub Actions 和用户完成。

## 1. 技术选型

| 领域 | 基线 | 状态 |
| --- | --- | --- |
| 前端 | Vue 3、TypeScript、Vite，组合式 API | 需求已确认 |
| 路由与状态 | Vue Router、Pinia；敏感配置不得持久化到 Pinia | 需求已确认 |
| 样式 | 自定义 CSS 与主题变量，避免重型 UI 库 | 需求已确认 |
| 移动容器 | Capacitor；`core` / `android` / `cli` 同一主版本 | 需求已确认 |
| Android 工具链 | Node.js 20、JDK 21、Android SDK 35、Build Tools 35.0.0 | 需求已确认 |
| 本地数据库 | SQLite，唯一结构化业务存储，版本化迁移 | 需求已确认 |
| 原生扩展 | Kotlin + Capacitor 插件，承载提醒、重启恢复、语音和动态图标 | 需求已确认 |
| AI 接口 | OpenAI 兼容 Chat Completions，支持 Tool Calling | 需求已确认 |
| 安全存储 | Android Keystore 保护 API Key 与 WebDAV 密码 | 需求已确认，插件形态待技术选型 |
| 构建 | GitHub Actions；个人使用只产出签名 Release，密钥由生成工作流产出后手动填入 Secrets | 已落地，待 Runner 验证 |

Capacitor core/android/cli 已锁定 7.6.11，Vite 锁定 6.4.6，精确版本记录在 package-lock.json。

## 2. 分层与依赖方向

```text
表现层  views / components / stores / router
   │ 只调用应用服务与状态编排，不执行 SQL
   ▼
Agent 层  AgentManager / AgentRouter / AgentRuntime
   │ AIClient / PromptManager / ContextManager / TimeParser
   │ ToolRegistry / ToolExecutor
   │ 只能提出并执行经校验的白名单工具调用
   ▼
业务层  MemoService / CategoryService / ReminderService
   │ OperationService / BackupService 等
   │ 唯一业务写入通道；负责事务、校验、日志与确认
   ▼
数据与安全层  Repository / SQLite 迁移 / Secure Storage
   │
   ▼
Capacitor 桥接  Local Notifications / Exact Alarm / BootReceiver
                 SpeechRecognizer / Dynamic Icon
```

关键规则：

1. 表现层和 Agent 层不能把 SQL 当作接口；Repository 只服务业务层。
2. Agent 层提出操作，业务层决定是否允许、是否要确认以及如何落库。
3. 原生提醒是独立可靠性边界。提醒注册失败不回滚已经保存的备忘录，但必须回写失败状态并提示权限或系统能力问题。
4. 外部 AI 与 WebDAV 均为可选能力；不可用时，手动备忘录与本地数据仍可用。

## 3. 目标目录

```text
ai-memo/
├── android/                     Capacitor Android 与 Kotlin 原生扩展
├── src/
│   ├── components/              memo / category / ai / reminder 等组件
│   ├── views/                   memo / assistant / alarm / settings
│   ├── services/                业务服务与写入门面
│   ├── ai/                      Runtime、Client、Router、Prompt、TimeParser 等
│   │   └── prompts/             内置只读模板与 include 片段
│   ├── database/                初始化、迁移、Repository
│   ├── router/ stores/ plugins/ utils/ types/
│   └── main.ts / App.vue
├── docs/                        需求、计划、架构、状态与决策
├── scripts/docs/                DOCX 生成脚本
├── tests/                       单元、契约与集成测试（按阶段增加）
├── capacitor.config.ts / package.json / vite.config.ts / tsconfig.json
└── .github/workflows/android-build.yml
```

当前已创建 `src/database`、`src/services`、`src/stores`、`src/components`、`src/views`、`src/utils` 与 `tests`；备忘录详情和编辑视图、分类管理组件及浏览器 SQLite 驱动均在第二阶段加入。

## 4. 数据架构

### 4.1 逻辑表

V4.3 第 10 节定义 12 张核心表：

| 领域 | 表 | 关键关系与不变量 |
| --- | --- | --- |
| 备忘录 | `memo` | `category_id` 可为空；删除分类不得级联删除事项 |
| 分类 | `category` | 分类建议只能引用已创建且启用的分类 |
| 提醒 | `reminder` | `memo_id UNIQUE`；每条备忘录最多一条有效提醒 |
| 智能分类 | `category_suggestions` | `expires_at` 持久化；多条建议独立，不阻塞对话 |
| 模型 | `ai_models` | 不存 API Key；引用安全存储中的凭据标识 |
| 智能体 | `ai_agents` | 内置全能助手不可停用、不可关路由、不可删；自定义采用软删除 |
| 提示词 | `ai_prompts` | `agent_id UNIQUE`；只保留这一条指向智能体的关联字段 |
| 提示词历史 | `ai_prompt_versions` | 保存内容、来源与归档状态；会话引用版本快照 |
| 会话 | `ai_conversations` | 保存智能体、模型、提示词版本及其快照，避免配置变更破坏历史 |
| 消息 | `ai_messages` | 包含角色、正文与工具调用记录 |
| 操作日志 | `operation_logs` | 保存前后快照、批次和撤销状态，是事务回滚的数据基础 |
| 全局设置 | `app_settings` | JSON 值；保存分类权重阈值、倒计时、撤销窗口等 |

### 4.2 推荐物理约定

以下约定已固化为迁移 v1 的物理基线：

- 主键采用应用生成的 UUID 文本，便于备份、恢复与未来同步；外键列与主键同型。
- 时间戳统一存 UTC 毫秒整数；需要本地时间含义的字段另存 IANA 时区名。仅展示层按设备时区格式化。
- 布尔值用 SQLite 整数 0 / 1；枚举用受约束的大写字符串；JSON 字段在写入和读出时经应用校验。
- `PRAGMA foreign_keys = ON`；外键、唯一约束和检查约束由迁移建立，不能只依赖界面校验。
- `memo` 至少保留 V4.3 的字段并补齐 `created_at`、`updated_at`、`completed_at`；手动表单的“备注”独立为 `remarks`，不与正文混用。
- 重复规则以 `reminder.repeat_rule` 为准并采用标准 RRULE；未启用提醒时表单中的重复设置不产生独立提醒实体。若产品需要“重复计划但不提醒”，应在 Q-002 改为在 `memo` 同步保存。
- 所有高频查询路径由迁移建立索引，例如计划时间、完成状态、分类过滤、待处理建议、会话与消息排序。

精确列、约束和索引以 `src/database/migrations.ts` 为唯一结构源。迁移 v2 将 `category_suggestions.suggested_category_id` 改为可空并保持 `ON DELETE SET NULL`，确保删除分类会清空历史建议引用而不会级联删除备忘录或提醒。

### 4.3 迁移与事务

- Android 使用 `CapacitorDriver` 操作原生 SQLite；浏览器开发预览使用 `WebSqliteDriver`（SQLite WASM），将数据库字节持久化到 localStorage，两者执行同一套迁移和 Service。
- 第二阶段新增 v2 迁移并在测试中验证：删除分类后，备忘录按“转为未分类”或“转移至其他分类”更新，提醒保留，历史分类建议的目标置空。
- 数据库版本只向前递增；每个版本拥有不可变的升级步骤和校验查询。
- 初始化、回滚测试与重复启动测试从空数据库和上一版本快照分别执行。
- 多表写入由 Service 开启事务；Android 提醒注册是外部副作用，不能假设与 SQLite 事务原子提交，因此需要可重试的状态与补偿流程。
- 迁移失败时保留旧数据并阻止业务继续写入，不以删除用户数据库作为恢复手段。

## 5. AI 与提示词边界

第三阶段已把上述链路落为可测试模块：`OpenAiCompatibleClient`、`ToolRegistry`、`ToolExecutor`、`AgentRuntime`、`AgentRouter`、`TimeParser` 与 `PromptManager`。高风险删除/批量操作在未确认时中断执行。

```text
用户输入
  → AgentRouter（手动指定优先；新会话关键词路由；兜底全能助手）
  → PromptManager（只读安全层 + 通用层 + 可编辑提示词 + 隔离的动态数据）
  → AIClient（流式，可降级非流式；有界工具循环）
  → ToolRegistry（工具白名单、Schema、权限、风险）
  → 参数校验 / 必要确认
  → ToolExecutor → Service → SQLite / 原生桥
  → 工具结果回传模型 → 最终回复
```

- 默认最大工具循环 `max_tool_iterations = 5`，由运行时硬限制，提示词不承担唯一守卫职责。
- 工具 Schema 由 ToolRegistry 生成并随请求发送；提示词只描述调用策略。
- 提示词中的用户数据放入隔离区块，不能覆盖只读安全层或获得额外工具权限。
- 参数优先级固定为：智能体显式值 > 模型默认参数 > 系统内置默认值；`NULL` 表示跟随模型。
- 新会话绑定最新提示词版本；已有会话保留创建时的版本快照。版本不足时按需求降级并记录日志。
- `rule_score` 与中置信度交互尚有产品歧义，分别见 Q-003、Q-004；在确认前不实现自动归类策略。

## 6. 提醒可靠性边界

- `reminder.memo_id UNIQUE` 表达一条备忘录最多一条有效提醒，重复由 RRULE 表达。
- 保存顺序为：先保存备忘录，再检查权限和系统能力，注册原生提醒，最后回写通知标识与状态。
- 修改时间先取消旧通知，再注册新通知；取消失败必须可观察，不能用新通知覆盖旧通知标识后丢失旧任务。
- Kotlin 层处理 `BOOT_COMPLETED`、时区和系统时间变化，直接读取持久化提醒并重排，不依赖拉起 WebView。
- 权限自检覆盖通知、精确闹钟、电池优化；具体 Android 版本判断在原生实现阶段用真机验证。
- 撤销删除必须恢复原提醒配置并重新注册原生通知，不能只恢复数据库行。

## 7. 安全与隐私

| 边界 | 控制 |
| --- | --- |
| WebView 导航 | Capacitor 导航白名单，禁止任意外部域名跳转 |
| 模型地址 | 仅 HTTPS；本地调试放行内网必须是显式开关且不进入生产默认 |
| 密钥 | API Key、WebDAV 密码经本地 `SecureStorage` 插件用 Android Keystore AES/GCM 加密后保存；UI 只显示掩码，浏览器开发使用显式回退 |
| 普通备份 | 不导出明文密钥；加密备份仅保护备份内容，不能替代安全存储 |
| AI 工具 | 白名单、参数 Schema、业务校验、风险确认、有界循环，禁止 SQL 工具 |
| 日志 | 不记录 Authorization、API Key、密码、完整敏感配置或原始密钥响应 |
| 仓库 | 签名文件与环境密钥不入库；CI 只从 Secrets 注入 |

## 8. 验证策略

- 纯函数和状态机：TimeParser、权重融合、路由、提示词组装、撤销规则用单元测试覆盖边界与失败分支。
- 数据层：迁移从空库逐级升级、外键与唯一约束、事务回滚、重启后持久化状态。
- AI：用模拟 OpenAI 兼容响应验证流式降级、坏 JSON、未知工具、越权、超过最大循环与确认前零写入。
- 原生提醒：必须经过 Android 构建和真机场景；仅验证 TypeScript 调用参数不构成“提醒可靠”的证据。
- 构建发布：CI 在 GitHub Runner 上只验证签名 Release；本地无法执行的环节在状态文档明确标为外部验证待办。
