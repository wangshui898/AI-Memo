# AI 智能备忘录 APP — 产品需求与技术实施方案

> **历史归档：** 本文档为早期 V4.3 评审稿，六智能体、Tool Calling、Debug/Release 双构建、系统语音识别、旧 SDK/依赖等描述已被后续实现取代。当前产品与重建基线请使用 [V5.0 产品与开发基线](AI智能备忘录产品与开发基线v5.0.md)。

> **文档版本：** V4.3（预设智能体与提示词优化版）
>
> **产品类型：** Android 优先的 AI 智能备忘录 APP
>
> **产品定位：** 本地优先 · AI 驱动 · 自然语言交互 · 智能分类 · 定时提醒
>
> **技术路线：** `Vue 3` + `TypeScript` + `Vite` + `Capacitor` + `SQLite`
>
> **构建方式：** GitHub 托管 + GitHub Actions 云端自动构建 APK
>
> **包名 / 名称：** `top.wangshui898.aimemo` / **AI备忘录**

## 一、产品定位与范围控制

### 1.1 核心定位

开发一款以 AI 为核心的本地优先智能备忘录 APP。用户无需手动填写复杂表单，只需通过文字或语音自然语言输入：

* *"明天下午 3 点提醒我去超市买东西。"*
* *"下周一上午 9 点开项目会议。"*
* *"记一下，汽车下个月需要保养。"*
* *"每天晚上 10 点提醒我吃药。"*
* *"把明天的会议改到下午 2 点。"*
* *"删除之前记录的买电脑计划。"*

**职责分工：** AI 负责理解意图、提取信息、识别时间、推荐分类；APP 负责数据持久化、提醒注册、分类管理、权限控制与操作安全。

### 1.2 核心设计原则

1. **本地优先：** 备忘录、分类、提醒、会话记录默认保存在本地 SQLite。
2. **AI 辅助：** AI 只负责推理与工具调用规划，业务写入必须经 APP Service 层。
3. **自然交互：** 通过多轮对话完成增、删、改、查、提醒设置与分类调整。
4. **开箱即用：** 内置多场景预设智能体与专业提示词，用户无需从零配置即可使用，也支持深度自定义。
5. **用户可控：** 删除、批量修改等高风险操作必须预览并由用户确认。
6. **提醒可靠：** 严格依赖 Android 原生系统通知与精确闹钟，禁止 JS 定时器替代。
7. **数据自主：** 支持本地备份/恢复（可选加密）及 WebDAV 同步。
8. **轻量化：** 无需注册登录，不依赖外部 Dify / Agent 后端。

### 1.3 优先级定义

| 优先级 | 定义                               | 核心范围                                                     |
| :----: | :--------------------------------- | :----------------------------------------------------------- |
| **P0** | 首期必须完成，构成最小可用闭环     | 手动备忘录管理、AI 对话增改查、预设智能体与提示词修改、分类建议确认、Android 原生提醒、本地持久化 |
| **P1** | 首版发布前应完成，缺失明显影响体验 | 语音输入、外观/导航定制、智能体克隆、提示词预览、本地备份恢复、权限自检向导 |
| **P2** | 首版后迭代，不阻塞发布             | WebDAV 同步、多设备冲突策略、APP 动态图标、分类记忆偏好      |

---

## 二、技术架构与安全约束

### 2.1 技术选型

| 模块       | 技术方案                               | 优先级 | 备注                                        |
| :--------- | :------------------------------------- | :----: | :------------------------------------------ |
| 前端框架   | Vue 3 + TypeScript + Vite              |   -    | 组合式 API                                  |
| 路由与状态 | Vue Router + Pinia                     |   -    | 严禁敏感配置入 Pinia 持久化                 |
| UI 样式    | 自定义 CSS（支持深色/主题色变量）      |   -    | 轻量化，避免重型 UI 库                      |
| 移动端容器 | Capacitor                              |   -    | **core / android / cli 主版本严格锁定一致** |
| 本地数据库 | SQLite（含版本化迁移机制）             |   -    | 唯一结构化数据存储                          |
| 安全存储   | Secure Storage（Android Keystore）     |   -    | 仅存 API Key、WebDAV 密码                   |
| AI 接口    | OpenAI 兼容 API（Chat Completions）    |   -    | 需支持 Tool Calling                         |
| 原生能力   | Kotlin 扩展 + Capacitor 插件           | P0/P1  | 精确闹钟、重启恢复、语音识别、动态图标      |
| 语音输入   | Android `SpeechRecognizer`             |   P1   | 识别结果回填输入框，不直接发送              |
| 数据备份   | SQLite / JSON（可选 AES-256-GCM 加密） |   P1   | 含版本校验与 SHA-256 完整性校验             |
| 云端同步   | WebDAV                                 |   P2   | 支持定时/手动上传下载                       |
| 代码与构建 | GitHub + GitHub Actions                |   -    | Node 20 / JDK 21 / SDK 35                   |

### 2.2 分层架构图

```text
Android APP
├── 1. 表现层（Vue 3 + TypeScript + Pinia + Router）
│   └── 备忘录 / AI 助手 / 闹钟 / 设置
├── 2. 业务层（唯一数据写入通道）
│   └── MemoService / CategoryService / ReminderService / OperationService / BackupService
├── 3. 内置 AI Agent 系统
│   ├── 调度与路由：AgentManager / AgentRouter / AgentRuntime
│   ├── 推理与解析：AIClient / PromptManager / ContextManager / IntentParser / TimeParser
│   └── 工具与执行：ToolRegistry / ToolExecutor
├── 4. 本地数据与安全层
│   └── SQLite（业务数据） + Secure Storage（密钥）
├── 5. Capacitor 原生桥接层
│   └── Local Notifications / Exact Alarm / BootReceiver / SpeechRecognizer / Dynamic Icon
└── 6. 外部服务（可选）
    └── OpenAI 兼容模型 API（强制 HTTPS） / WebDAV
```

### 2.3 WebView 与 AI 安全约束

* **域名白名单：** Capacitor `allowNavigation` 限制为白名单，禁止任意外部域名跳转。
* **HTTPS 强制：** 模型 Base URL 强制校验 `https://`（本地调试模式可开关放行内网 IP）。
* **密钥隔离：** API Key、WebDAV 密码仅存 Secure Storage，禁止写入配置文件、Pinia 持久化、普通备份与日志。
* **零直连数据库：** 模型仅可返回 Tool Call 请求，严禁直接执行 SQL 或绕过业务层校验。

---

## 三、页面结构与导航设计

### 3.1 底部导航（P0）

默认 4 个主入口：**备忘录（默认首页）**、**AI 助手**、**闹钟**、**设置**。

* **自定义能力（P1）：** 支持调整顺序、隐藏非必要入口、保存布局与恢复默认。
* **底线约束（P0）：** 至少保留 1 个可用主导航入口，禁止全部隐藏。

### 3.2 页面树

```text
APP
├── 备忘录（P0）
│   ├── 首页全局统计（全部待办 / 今日待办 / 即将提醒 / 已完成）
│   ├── 分类横向导航（含未分类筛选，无分类时自动隐藏）
│   ├── 搜索（标题 / 正文 / 分类名）
│   └── 备忘录列表 / 详情 / 手动编辑页
├── AI 助手（P0）
│   ├── 智能体切换与路由状态条
│   ├── 多轮对话流式面板 + 语音输入（P1）
│   ├── 高风险操作预览确认卡片
│   └── 历史会话列表
├── 闹钟（P0）
│   ├── 全部提醒 / 即将提醒 / 已触发 / 已取消 / 已完成
│   └── 提醒详情与时间调整
└── 设置
    ├── AI 配置（P0）：大模型管理 / 智能体管理 / 提示词管理
    ├── 分类管理（P0）
    ├── 通知设置（P0）：总开关、声音震动、提前量、系统权限自检向导（P1）
    ├── 个人资料（P1） / 外观设置（P1） / 导航管理（P1）
    ├── 数据备份与恢复（P1） / WebDAV（P2）
    └── APP 图标切换（P2） / 关于与版本日志（P2）
```

### 3.3 首次启动引导（P1，支持跳过）

无注册登录，首次冷启动提供 3 步轻量引导：

1. 配置 OpenAI 兼容模型 API Key（可跳过，仅使用手动备忘录）。
2. 一键检测并申请通知权限与精确闹钟权限。
3. 可选导入预设分类模板（工作 / 生活 / 学习 / 健康）。

---

## 四、备忘录核心功能

### 4.1 首页展示与交互（P0）

* **全局统计：** 顶部四项统计（全部待办、今日待办、即将提醒、已完成）基于本地 SQLite 实时计算，**不随分类 Tab 切换而变化**。
* **分类导航：** 无分类时隐藏整个区域；超出屏幕横向滚动不换行；选中状态持久化；删除当前选中分类自动切回「全部」；支持筛选「未分类」。
* **列表卡片：** 展示标题、内容摘要、分类、创建时间、计划执行时间、提醒/完成状态；默认按计划执行时间升序（无时间按创建时间降序）。大数据量支持分页或虚拟列表（P1）。

### 4.2 手动新增与编辑字段（P0）

| 字段        | 必填 | 说明                                               |
| :---------- | :--: | :------------------------------------------------- |
| 标题        |  是  | 核心事项摘要                                       |
| 内容        |  否  | 详细说明                                           |
| 分类        |  否  | 从已启用分类中选择                                 |
| 日期 / 时间 |  否  | 计划执行时间（保存时区）                           |
| 是否提醒    |  否  | 开启后注册系统原生通知                             |
| 重复规则    |  否  | 不重复 / 每天 / 每周 / 每月 / 自定义（标准 RRULE） |
| 优先级      |  否  | 普通 / 重要 / 紧急                                 |
| 备注        |  否  | 补充说明                                           |

**修改约束：** 必须通过真实 `memo.id` 定位；仅更新用户明确修改的字段，未提及字段保持原值；多条匹配时必须先让用户选择；修改提醒时间后必须先取消旧通知再注册新通知。

### 4.3 结构化时间解析（`TimeParser`，P0）

**严禁模型直接计算 Unix 时间戳。** 统一流程如下：

1. **模型输出结构化描述：** `{ "date_expr": "tomorrow", "time_expr": "15:00", "repeat_rule": "FREQ=DAILY" }`。
2. **APP 端换算：** `TimeParser` 结合当前系统时间、APP 时区换算为时间戳并保存 `timezone`。
3. **回显确认：** 与用户输入一起展示（如 *"已理解为：明天 15:00（每日重复）"*）。
4. **歧义与过期处理：**
   * 表达模糊（如 *"明天下午提醒我"* 无具体时间）→ AI 必须追问，禁止擅自编造时间。
   * 解析时间早于当前系统时间 → 提示用户确认是否顺延至次日或仍按过去时间记录。

---

## 五、AI 自动分类系统

### 5.1 分类管理（P0）

字段：`id`、`name`、`icon`、`color`、`description`、`keywords`、`sort_order`、`enabled`、`created_at`。

* AI **只能**从用户已创建且启用的分类中选择，禁止擅自创建新分类。
* 用户无任何启用分类时，跳过自动分类且不弹出确认卡片。
* AI 获取分类列表的唯一途径为动态变量 `{{categories}}`。
* 删除分类时提供选项：**转为未分类（默认推荐）** / **转移至其他分类** / **取消删除**；严禁级联删除备忘录或提醒。

### 5.2 三路加权置信度融合（P0）

不单一依赖模型自报置信度，计算公式：

$$\text{final\_score} = w_1 \cdot \text{keyword\_score} + w_2 \cdot \text{model\_score} + w_3 \cdot \text{rule\_score}$$

| 参数            |  初始默认   | 计算说明                            |
| :-------------- | :---------: | :---------------------------------- |
| `keyword_score` | $w_1 = 0.4$ | 分类关键词在事项文本中的命中权重    |
| `model_score`   | $w_2 = 0.4$ | 模型自评置信度（仅作参考项）        |
| `rule_score`    | $w_3 = 0.2$ | 分类描述语义匹配度 / 历史偏好（P2） |

**处理阈值（存入 `app_settings`，可配置）：**

* `≥ 0.80`：高置信度，推荐分类并弹出确认提示。
* `0.60 ~ 0.79`：中置信度，谨慎判断，不自动强制归类。
* `< 0.60`：低置信度，直接归入未分类。

### 5.3 分类确认交互与倒计时恢复（P0）

**按钮顺序固定：`接受` → `修改` → `调整分类`。**

```text
┌─────────────────────────────┐
│ ✓ 备忘录创建成功             │
│                             │
│ 明天下午 3 点去超市买东西     │
│ AI 推荐分类：生活            │
│                             │
│  [接受]  [修改]  [调整分类]  │
│      5 秒后自动接受          │
└─────────────────────────────┘
```

* **数据落库时机：** 创建成功后立即保存备忘录，但确认前 `memo.category_id` 保持为 `NULL`；仅在「接受」或「倒计时超时」后写入推荐分类 ID。
* **按钮行为：**
  * **接受：** 写入推荐分类，结束倒计时。
  * **修改：** 停止倒计时，打开编辑页（保存更新原记录，不重复创建）；若用户未手动改分类，保留待确认建议状态。
  * **调整分类：** 停止倒计时，打开分类选择器，选定后立即生效（手动优先级最高）。
* **防回收倒计时：** 时长可配置（3~10 秒，默认 5 秒）。不依赖 `setTimeout`，将 `expires_at` 持久化至 `category_suggestions` 表；APP 从后台恢复或重启时按真实剩余时间续算，已过期则自动执行接受。多条建议相互独立，不阻塞对话。

---

## 六、内置 AI Agent 与对话系统

### 6.1 对话能力与语音方案

* **基础交互（P0）：** 多轮对话、新建/删除会话、切换智能体/模型、流式输出、停止生成、复制回复。
* **语音输入（P1）：** 通过 Kotlin 插件调用 Android `SpeechRecognizer`；动态申请 `RECORD_AUDIO` 权限；识别文本**回填至输入框**，由用户确认发送。

### 6.2 意图枚举与 Tool Calling 机制

**支持意图：** `CREATE`、`UPDATE`、`DELETE`、`QUERY`、`COMPLETE`、`REOPEN`、`SET_REMINDER`、`CANCEL_REMINDER`、`BATCH_UPDATE`、`UPDATE_CATEGORY`。

**工具定义与容错：**

* 工具列表：`query_memos`、`create_memo`、`update_memo`、`delete_memo`、`complete_memo`、`reopen_memo`、`set_reminder`、`cancel_reminder`、`query_calendar`、`batch_update`、`update_category`。
* 参数 Schema 统一由 `ToolRegistry` 动态生成并随请求发送，**提示词中只写调用策略，不重复描述参数结构**。
* `AIClient` 必须包含流式/非流式降级、JSON 容错修复、单轮最大 Tool 调用深度限制（默认 `max_tool_iterations = 5`，防止死循环）。

**执行链路：**

```text
用户输入 → AgentRuntime → AIClient 调用模型 → 返回文本 / Tool Call
→ ToolRegistry 校验工具白名单与权限 → 业务参数校验 → 高风险操作预览确认
→ ToolExecutor → 业务 Service → SQLite / Android 通知 → 结果回传模型 → 最终回复
```

### 6.3 模型管理与参数优先级（P0）

* 支持多模型配置（显示名称、Base URL、Model Name、API Key、API 类型、默认参数、启用/默认开关）与**连接测试**（返回状态、耗时、错误明细）。
* **参数覆盖优先级：** `智能体显式设置值` > `模型默认参数` > `系统内置默认值`（智能体存 `NULL` 表示“跟随模型”）。
* 停用/删除模型时：进行中的轮次使用快照完成；新轮次报错并提示切换；删除模型前提示关联智能体切换，并清理 Secure Storage 中对应的 API Key。

### 6.4 预设智能体矩阵（开箱即用，P0）

APP 首次初始化时内置 **6 个常用场景智能体**，每个智能体均预置了打磨好的专业提示词（用户可随时修改或恢复默认）：

| 序号  | 智能体名称         | 定位与职责                               | 默认路由关键词示例                       | 特殊规则                         |
| :---: | :----------------- | :--------------------------------------- | :--------------------------------------- | :------------------------------- |
| **1** | **全能备忘录助手** | 通用增删改查、分类与提醒（系统兜底）     | 兜底接管所有未匹配意图                   | **不可停用、不可关路由、不可删** |
| **2** | **工作助手**       | 会议纪要、项目待办、任务拆解与截止提醒   | 开会、项目、汇报、周报、需求、DDL、同事  | 可修改/停用/恢复默认             |
| **3** | **生活助理**       | 购物清单、家务缴费、车辆保养、日常杂事   | 买东西、超市、水电费、快递、保养、家务   | 可修改/停用/恢复默认             |
| **4** | **日程规划助手**   | 时间规划、周/日安排、冲突检查与批量排期  | 规划、安排、下周、行程、日程表、计划     | 可修改/停用/恢复默认             |
| **5** | **健康管家**       | 用药提醒、体检复查、运动打卡、作息饮水   | 吃药、体检、挂号、跑步、喝水、睡觉、复查 | 可修改/停用/恢复默认             |
| **6** | **学习助手**       | 读书笔记、课程复习、考试倒计时、知识卡片 | 复习、考试、背单词、网课、读书、作业     | 可修改/停用/恢复默认             |

### 6.5 自定义智能体与自动路由

* **手动新建与克隆：**
  * **手动新建（P0）：** 填写名称、图标、模型、工具权限后保存，系统自动为其生成一条关联的提示词记录（带一份通用默认模板），用户可随后进入提示词页自由修改。
  * **克隆智能体（P1）：** 一键复制任意现有智能体（内置或自定义）的配置与提示词副本，在此基础上微调即可。
* **软删除机制：** 内置智能体不可删除；自定义智能体执行软删除（`is_deleted = 1`），保留提示词与历史会话引用不断裂。
* **工具权限：** 采用带版本号的白名单 JSON 存储（如 `{"v":1,"allowed":["query_memos","create_memo"]}`）。全关时允许保存，启用时提示“仅可对话，无法操作备忘录”。
* **`AgentRouter` 自动路由（首期无额外 LLM 调用）：** 基于关键词与分类描述匹配。规则：
  1. 用户手动指定智能体时绝对优先。
  2. 新会话未指定时自动路由，UI 显示 `已路由到「X」，点击切换`。
  3. 仅可路由至已启用且允许路由的智能体；无法匹配时兜底至「全能备忘录助手」。
  4. 已有会话固定绑定当前智能体，不随消息切换（除非用户主动更换）。

---

## 七、提示词管理（Prompt Management）

### 7.1 与智能体的关系（1:1 独立维护）

* **单向强关联：** 每个智能体对应唯一一份提示词主记录，仅在 `ai_prompts` 表保留 `agent_id UNIQUE` 外键，禁止双向冗余外键。
* **内置与自定义隔离：** 6 个预设智能体的默认提示词作为只读模板存放于 `src/ai/prompts/`，支持 `{{> include "common" }}` 片段复用（仅限内置模板）。用户修改后的内容保存于 SQLite，**APP 升级不会覆盖用户的自定义提示词**。
* **恢复默认：** 点击「恢复默认」仅将提示词切回内置模板，**不影响**智能体的名称、模型、工具权限与历史聊天记录。

### 7.2 预设提示词核心模板方向（示例）

为保证开箱体验，每个内置智能体的默认提示词均包含「角色定位 + 提取重点 + 回复风格」：

* **全能备忘录助手：** 简洁直接，优先提取时间、事项与分类，信息不全时主动追问。
* **工作助手：** 专业干练，自动识别会议时间/地点/参会人，对长任务主动拆解为子待办。
* **生活助理：** 亲切自然，擅长整理购物清单、周期性生活缴费与纪念日提醒。
* **日程规划助手：** 条理清晰，先调用 `query_calendar` 检查冲突，再给出合理时间段建议。
* **健康管家：** 温和细致，重点关注吃药/运动的重复周期（`repeat_rule`），提醒语气友好。
* **学习助手：** 鼓励式风格，强调截止时间与复习频率，支持将知识点整理为备忘录正文。

### 7.3 分层组合与动态变量

运行时 `PromptManager` 按固定顺序组装 System Prompt（只读层不可被用户覆盖）：

```text
1. [只读] APP 系统安全规则
2. [只读] 通用规则模板（common）
3. [可编辑] 当前智能体生效提示词（自定义优先，否则内置默认）
4. [运行时注入] 动态变量替换（用户数据置于隔离数据区块，防提示词注入）
5. [运行时注入] 会话上下文与当前关联 memo ID
```

**白名单动态变量：** `{{current_time}}`、`{{current_date}}`、`{{timezone}}`、`{{agent_name}}`、`{{conversation_id}}`、`{{categories}}`（分类唯一来源）、`{{user_name}}`。禁止任意表达式；未知变量在保存前提示拦截。

### 7.4 版本管理与预览

* **版本归档：** 每次保存/导入/恢复生成新版本（记录来源 `default` / `user_edit` / `import` / `restore`）。每份提示词保留最近 **50 个版本**，超出自动归档；**生效中与被会话引用的版本永不归档**。
* **版本兜底降级：** 新会话使用最新版本，已有会话使用创建时绑定的版本快照；若快照因异常失效，自动降级至当前 `active` 版本并记录日志，不阻断对话。
* **调试预览（P1）：** 编辑页提供「预览运行时最终提示词」功能，展示变量替换后的完整请求文本。

---

## 八、闹钟与 Android 原生提醒

### 8.1 提醒规则与权限自检（P0）

* **1:1 关系：** 一条备忘录最多对应一条有效提醒（`reminder.memo_id UNIQUE`），重复逻辑由 `repeat_rule`（标准 RRULE）表达。
* **原生可靠性保障：** 适配 Android 各版本通知权限与精确闹钟权限（`SCHEDULE_EXACT_ALARM`）；设置页提供**权限自检向导（P1）**（检测通知、精确闹钟、忽略电池优化状态）。
* **重启与时区恢复：** Kotlin 原生层注册 `BOOT_COMPLETED` 与时区/时间变更广播接收器，直接读取本地持久化数据重注册闹钟，避免拉起 WebView 导致超时失败。

### 8.2 注册流程

```text
保存备忘录至 SQLite → 判断是否开启提醒
→ 检查通知权限与精确闹钟能力 → 注册 Android 原生通知 → 写回 notification_id 与状态
```

*注册失败时严禁回滚备忘录数据，必须保留事项并明确提示“提醒未成功注册，请检查系统权限”。*

---

## 九、操作日志与撤销机制

* 记录范围：新增、修改、删除、完成、重新打开、分类调整、提醒调整。
* **撤销窗口：** 仅允许撤销**最近一次操作（含同一 `batch_id` 的批量原子操作），且在 N 分钟内**（默认 5 分钟，可在 `app_settings` 配置），防止通知 ID 复用导致恢复错乱。
* **完整恢复：** 撤销删除时必须按事务恢复备忘录、原分类关系及提醒配置，并**重新注册 Android 系统通知**。

---

## 十、本地数据库表结构设计

| 表名                   | 核心字段与关键约束                                           | 说明                             |
| :--------------------- | :----------------------------------------------------------- | :------------------------------- |
| `memo`                 | `id`(PK), `title`, `content`, `category_id`(nullable), `scheduled_at`, `timezone`, `priority`, `status`, `source`, 时间戳 | 备忘录主表                       |
| `category`             | `id`(PK), `name`, `icon`, `color`, `description`, `keywords`, `sort_order`, `enabled`, `created_at` | 分类表                           |
| `reminder`             | `id`(PK), `memo_id`(**UNIQUE**), `remind_at`, `timezone`, `repeat_rule`, `notification_id`, `status`, 时间戳 | 提醒表（与 memo 1:1）            |
| `category_suggestions` | `id`(PK), `memo_id`, `suggested_category_id`, `confidence`, `status`, `created_at`, `expires_at`, `handled_at` | 分类建议与倒计时持久化           |
| `ai_models`            | `id`(PK), `name`, `base_url`, `model_name`, `api_type`, `temperature`, `max_tokens`, `timeout`, `is_enabled`, `is_default` | 模型配置（**无 API Key**）       |
| `ai_agents`            | `id`(PK), `name`, `description`, `icon`, `model_id`, `tool_permissions`(JSON), `temperature`/`max_tokens`/`timeout`(NULL跟随模型), `is_builtin`, `is_enabled`, `is_default`, `auto_route_enabled`, `sort_order`, `is_deleted` | 智能体表（无 `prompt_id`）       |
| `ai_prompts`           | `id`(PK), `agent_id`(**UNIQUE**), `default_prompt`, `custom_prompt`, `active_version_id`, `is_customized`, 时间戳 | 提示词主表（唯一关联方向）       |
| `ai_prompt_versions`   | `id`(PK), `prompt_id`, `version`, `content`, `source`, `is_archived`, `remark`, `created_at` | 提示词历史版本表                 |
| `ai_conversations`     | `id`(PK), `title`, `agent_id`, `agent_name_snapshot`, `model_id`, `model_name_snapshot`, `prompt_version_id`, `prompt_version_snapshot`, `created_at` | 会话表（含快照）                 |
| `ai_messages`          | `id`(PK), `conversation_id`, `role`, `content`, `tool_calls`(JSON), `created_at` | 消息记录表                       |
| `operation_logs`       | `id`(PK), `batch_id`, `action_type`, `target_id`, `before_data`, `after_data`, `can_undo`, `is_undone`, `created_at` | 操作日志与撤销表                 |
| `app_settings`         | `key`(PK), `value`(JSON), `updated_at`                       | 全局阈值、权重、倒计时、撤销窗口 |

**数据库约束：** 建立列表排序、pending 建议、会话时间等高频索引；使用版本化 SQL 迁移；所有写入经 Service 层并按需开启事务。

---

## 十一、数据备份、加密与 WebDAV

* **本地备份（P1）：** 支持 SQLite 文件完整备份与 JSON 导出（必含 `ai_prompt_versions`）；支持可选密码加密（**PBKDF2 派生密钥 + AES-256-GCM**）。JSON 备份顶层包含 `format_version`、`db_version`、`exported_at`、`checksum`（SHA-256）。
* **本地恢复（P1）：** 支持完整覆盖与数据合并；恢复前校验版本兼容性与完整性，失败不破坏原数据；恢复后重载数据、校验 `active_version_id`、重建 Android 闹钟注册（**不导出/导入明文 API Key**）。
* **WebDAV 同步（P2）：** 配置地址、用户名、密码（存 Secure Storage）、远程目录与自动备份频率；支持测试连接、上传/下载、列表与删除。

---

## 十二、工程目录与 CI/CD 构建

### 12.1 目录结构

```text
ai-memo/
├── android/                                    # Capacitor Android 工程与 Kotlin 原生扩展
├── src/
│   ├── components/                             # 通用及业务组件（memo/ category/ ai/ reminder/）
│   ├── views/                                  # 页面视图（memo/ assistant/ alarm/ settings/）
│   ├── services/                               # 唯一数据写入通道（Memo/Category/Reminder/Operation/Backup）
│   ├── ai/                                     # AgentRuntime / AIClient / PromptManager / TimeParser / ToolRegistry 等
│   ├── ai/prompts/                             # 内置只读模板（system.ts / common.ts / general/ / work/ / life/ / schedule/ / health/ / study/）
│   ├── database/                               # SQLite 初始化、版本迁移与 Repository
│   └── router/ stores/ plugins/ utils/ types/
├── capacitor.config.ts / package.json / vite.config.ts / tsconfig.json
└── .github/workflows/android-build.yml
```

### 12.2 GitHub Actions 构建规范

* **环境：** Node.js 20、JDK 21、Android SDK 35、Build Tools 35.0.0。
* **触发：** 手动触发、Push 构建 Debug APK、Release Tag 构建正式 Release APK 并发布。
* **签名管理：** Release 固定使用 JKS 签名（保证后续版本覆盖升级安装），通过 GitHub Secrets 注入：`KEYSTORE_BASE64`、`KEYSTORE_PASSWORD`、`KEY_ALIAS`、`KEY_PASSWORD`。

---

## 十三、开发阶段与验收清单

### 13.1 阶段规划

| 阶段 | 核心交付内容                                                 | 优先级 |
| :--: | :----------------------------------------------------------- | :----: |
|  一  | 基础框架（Vue3+TS+Capacitor+SQLite、迁移机制、底部导航）     |   P0   |
|  二  | 备忘录基础（统计、列表、增删改、分类管理、搜索）             |   P0   |
|  三  | AI 系统（6 个预设智能体与提示词初始化、模型管理、Tool Calling、AgentRouter、TimeParser） |   P0   |
|  四  | 智能分类（置信度融合、三按钮确认、防回收持久化倒计时）       |   P0   |
|  五  | 系统提醒（通知权限、精确闹钟、重复提醒、原生重启恢复）       |   P0   |
|  六  | 体验与数据（语音输入、权限自检、备份加密、外观定制、WebDAV、动态图标） | P1/P2  |
|  七  | 构建与真机测试（GitHub Actions 固定签名打包、杀后台/重启/断网异常验证） |   P0   |

### 13.2 核心验收标准

* [ ] **基础功能（P0）：** 增删改查、完成/重开、全局统计不随分类变化、无分类自动隐藏导航栏、删除分类不删事项。
* [ ] **分类确认（P0）：** 按钮顺序正确（接受→修改→调整分类）；倒计时可配置且杀后台重启后状态准确；接受或超时前 `category_id` 为空。
* [ ] **AI 与预设智能体（P0）：** 首次启动自带 6 个预设智能体（含全能兜底）及对应提示词；支持修改提示词、恢复默认、版本归档及手动新建/软删除自定义智能体；AI 无法绕过 Service 层或执行未授权工具。
* [ ] **时间与提醒（P0）：** 模型不直接输出时间戳；APP 退出及手机重启后提醒正常触发；改时间旧通知取消；注册失败不丢失备忘录。
* [ ] **构建与文档（P0/P1）：** Actions 成功产出固定签名的 Release APK 且可升级安装；同步维护 `DEVELOPMENT_PROGRESS.md` 与 `README.md`。

---

## 十四、核心开发约束

1. 严格使用 `Vue 3 + TypeScript + Vite + Capacitor + SQLite`，禁止擅自更换技术栈（如 Flutter/RN）。
2. 所有数据库操作经 Service 层，AI 仅通过 Tool Calling 请求操作，严禁直连 SQLite。
3. Android 提醒必须走系统原生能力，禁止使用 JS 定时器模拟或冒充原生提醒。
4. 模型不得直接输出最终时间戳，必须经 `TimeParser` 换算。
5. API Key 严禁明文提交 GitHub 或写入日志。
6. 每完成一个阶段须更新 `DEVELOPMENT_PROGRESS.md`（使用 `[x]` 已完成、`[/]` 进行中、`[ ]` 未完成、`[!]` 阻塞），并在交付后生成完整 `README.md`。

## 十五、关于文档

文档目录: docs

文档列表:

- **AGENTS.md**

  告诉 AI 项目是什么、使用什么技术、遵循什么开发规范。

- **PROJECT_STATUS.md**

  记录已经完成什么、正在做什么、还有什么没做。

- **ARCHITECTURE.md**

  记录目录结构、模块关系、数据结构、技术选型。

- **CHANGELOG.md**

  记录每次开发修改了哪些文件、修复了什么问题。







