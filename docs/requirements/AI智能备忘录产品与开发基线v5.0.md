# AI 备忘录产品与开发基线 V5.0

> 状态：当前唯一产品需求与重建基线
> 更新日期：2026-12-26
> 适用版本：当前 `main`，数据库 schema v15，应用版本 `1.0.<run>`
> 说明：V4.3 描述的是早期六智能体、Tool Calling、Debug/Release 双构建和系统语音识别方案，已被实际交付取代。本文件以当前代码、测试和用户最终确认的交互为准；V4.3 与旧 DOCX 仅保留作历史评审稿。

## 1. 产品定位

AI 备忘录是一款 Android 优先、本地优先的智能记录应用，包名 `top.wangshui898.aimemo`。它把“内容记忆”“定时事项”“提醒”和“AI 对话”区分开：

- 只有内容、没有明确时间或提醒语义的话，例如“记得买牛奶”，进入便签。
- 有明确日期/时间，或用户明确要求提醒、安排、预约的事项，进入备忘录。
- 提醒时间可以与计划时间不同，支持提前、延后和“从现在起 N 分钟后”。
- 模型只把自然语言理解成受约束参数；APP 负责时间换算、校验、追问、业务写入、提醒注册、回读确认和结果展示。
- 用户不配置模型时，手动备忘录、便签、分类、搜索、原生提醒、备份、导入导出和更新功能仍可使用。

核心原则：

1. **本地数据优先**：业务数据写入本地 SQLite；除用户配置的 AI/语音服务和可选 WebDAV/更新检查外，不依赖云端。
2. **单一业务智能体**：只有一个“备忘录智能体”，不提供 AgentRouter、多智能体或独立提示词设置页面。
3. **模型不写库**：模型不能执行 SQL、生成最终时间戳或自行宣布成功。
4. **可验证执行**：AI 写操作使用 APP 生成的 operation UUID，写入后回读；失败、重复、候选不唯一和追问均有持久化状态。
5. **原生可靠性**：提醒由 Android AlarmManager、通知和前台铃声服务完成，JS 定时器只负责界面刷新。
6. **安全存储**：API Key 和 WebDAV 密码不进入 SQLite、普通备份、日志或仓库。

## 2. 技术基线

| 层 | 当前方案 |
| --- | --- |
| 前端 | Vue 3.5.48、Vue Router 5.7.7、Pinia 4.1.1、TypeScript 6.0.3、Vite 8.4.6 |
| Android | Capacitor Core/Android/CLI 9.x、`@capacitor-community/sqlite` 9.0.0、Capacitor App 9.x |
| 测试 | Vitest 5.1.2、vue-tsc 3.4.4；当前 29 个测试文件、161 个用例 |
| 数据库 | SQLite 版本化迁移 v1-v15；业务、模型、会话、操作账本和设置均在本地数据库 |
| 原生桥 | Java 插件：SQLite、安全存储、动态图标、系统栏、原生提醒、语音录音、WebDAV、本地备份、应用更新 |
| CI/CD | GitHub Actions；Node.js 24、npm 12.2.3、Temurin JDK 25、Gradle 9.8.2、AGP 9.4.1、Android SDK 37 / Build Tools 37.0.0 |
| 发布 | `main` push 自动构建并创建 `v<versionName>` GitHub Release，同时上传版本化 APK、`update.json` 与 Actions Artifact；手动 dispatch 可填写说明或关闭发布 |
| 最低系统 | Android 8.0+ |

构建命令：`npm run typecheck`、`npm test`、`npm run build`、`npm run cap:sync`。本地不要求安装 Android SDK；签名 APK 由 GitHub Runner 构建。

## 3. 信息架构与导航

底部四入口：**备忘录、AI 助手、闹钟、便签**。顺序和显隐可由外观设置调整；任意文字输入聚焦时底栏隐藏，并收缩底部安全留白，使输入框贴近输入法上沿。

设置页顺序固定为：

1. 用户头像
2. 分类管理
3. 外观与布局
4. 闹钟设置
5. 备份与恢复
6. 模型配置
7. 智能体设置
8. APP 图标设置
9. 统计功能
10. 权限检查
11. 关于 AI-Memo

主要路由：`/memo`、`/memo/new`、`/memo/:id`、`/memo/:id/edit`、`/assistant`、`/alarm`、`/notes`、`/notes/:id`、`/settings`。

Android 系统返回键先关闭确认框、弹层、历史抽屉、下拉菜单和选择器，再沿应用内真实页面栈逐级返回；冷启动直达无历史子页时才回落对应父页。根主界面 `/memo` 首次返回显示约 2 秒的“再按一次返回键退出 AI-Memo”，窗口内第二次返回才退出；离开主界面或超时不累计。

## 4. 数据模型与迁移

SQLite 是结构化业务唯一来源；UI 与 AI 不直接拼写数据库，业务写入经 Service。所有 schema 修改必须新增迁移。

### 4.1 表与职责

- `category`：名称、图标、颜色、描述、关键词、排序、启用状态。
- `memo`：标题、正文、旧兼容 `remarks`、分类、计划时间/时区、优先级、状态、来源、创建/更新/完成/置顶/删除/排序时间、AI operation ID、提醒提前/延后分钟。
- `quick_notes`：便签标题、正文、分类、创建/更新、置顶、完成归档、删除、排序、AI operation ID。
- `reminder`：与 memo 1:1，保存 `remind_at`、时区、重复规则、单卡响铃次数、原生通知 ID、`scheduled/triggered/cancelled/completed/failed`。
- `reminder_fires`：原生真实回传后的响铃历史，保存标题/正文快照、计划/触发时间、重复规则；`(reminder_id, scheduled_at)` 唯一。
- `category_suggestions`：分类建议及持久化倒计时状态。
- `ai_models`：对话/语音模型元数据；API Key 不在表内。
- `ai_agents`：保留历史结构，但运行时只启用 `builtin-general`“备忘录智能体”。
- `ai_prompts` / `ai_prompt_versions`：内置/自定义提示词与版本；旧多智能体记录只为兼容保留。
- `ai_conversations` / `ai_messages`：会话和消息；`ai_messages.metadata` 保存结果卡片/确认/撤回展示状态，不进入模型上下文。
- `operation_logs`：手动业务操作的 before/after 与撤销信息。
- `assistant_operations`：AI 操作账本、待补充状态、候选列表、updateArgs、操作 payload/result/error。
- `usage_events`：模型请求/旧路由统计。
- `app_settings`：JSON/字符串设置，包括备份、闹钟、语音、分类权重、远程提示词、手动排序、更新加速器、更新状态和重大更新短期忽略截止时间。

### 4.2 迁移摘要

- v1-v11：核心表、便签、usage、置顶/排序、软删除、AI operation、真实提醒历史、模型 purpose。
- v12：memo 增加 `remind_before_minutes` / `remind_after_minutes`（0～10080）。
- v13：reminder 增加可空 `ring_count`（NULL/1/3）。
- v14：quick_notes 增加可空分类外键，删除分类置空。
- v15：ai_messages 增加可空 metadata。

时间戳统一 UTC 毫秒；展示按本地时区；用户计划时间与提醒分钟为结构化整数。

## 5. 备忘录

### 5.1 主页与统计

- 顶部搜索、分类条、六张横向统计卡：全部、今日待办、即将提醒、已过期、已完成、已删除。
- 统计与当前分类 scope 联动；点击统计切换 smart view，再点当前项回到全部待办。
- 从其他页面返回时立即显示缓存并后台静默刷新；首次无缓存才显示“加载中…”。
- 分类条支持排序、隐藏，最多保留一个可导航项由前端约束。
- 列表标题最右提供半透明窄排序菜单：上方“到期时间”，首次剩余时间短→长；下方“优先级”，首次高→低；再点反向、第三次默认。未启用箭头框留空，活动显示 ↑/↓；置顶始终优先，无到期时间最后，同值保持原序，排序时隐藏四点手柄并暂停拖拽。

### 5.2 卡片

- 卡片不显示正文摘要和创建时间；点击卡片进入详情，正文只在详情完整展示。
- 顶部显示标题、状态徽章、置顶/重启/恢复与四点手柄，删除图标移到卡片右上角并排在该行最末。
- 有 scheduledAt 时在标题下显示红色“提前 N 分钟提醒 / 延后 N 分钟提醒”，随后是一张淡蓝圆角时间卡：计划时间在上、提醒时间在下；提醒未开启显示“未开启”。
- 计划与提醒不同且提醒 scheduled 时，仅提醒行使用柔和蓝文字加粗；不使用红色背景。
- 底部为正常文档流 Flex 行：左侧分类下拉与优先级；右侧操作区把完成/重启放在最右，喇叭位于完成前，删除不再占用底栏。分类无论是否已分类都可下拉，菜单含未分类、所有启用分类和当前勾选，可清回未分类。
- 喇叭开启时，其左侧动态显示提醒频率胶囊，数据来自该备忘录 reminder 的 `repeat_rule`；下拉可选“不重复、每天、每周、每月”，选择后按原提醒时间重新注册原生任务。点喇叭关闭后频率胶囊立即消失；重新开启沿用已保存频率。
- 已过期卡片的喇叭无论数据库旧状态如何都动态显示为关闭样式，点击只提示“已过期不可开启”，不会重新注册闹钟，也不改变底层重复记录。
- 卡片高度随内容自动撑开；紧凑/标准/舒适高度通过 CSS 变量作用于玻璃卡片内边距。
- 操作：0.6 秒主体长按进入拖动准备，移动超过 4px 后跟手；0.18 秒四点短按确认，确认前移动超过 8px 让原生滚动。拖动实时让位、松手乐观重排并持久化。
- 分类菜单展开时，第一次点击任何外部/当前卡片区域只关闭菜单并消费点击；第二次才进入详情或触发按钮。

### 5.3 新增/编辑与详情

- 表单: 标题必填、三行正文、分类、优先级、时间、提醒、重复规则；不提供备注。
- 分类/优先级/重复使用自绘 `GlassOptionPicker`，时间使用 `GlassDateTimePicker`（月历、快捷日期、时分步进、分钟档），不弹原生选择器。
- “识别自然语言”为醒目渐变按钮，弹出微信式单行输入条；一次点按识别按钮即收键盘并请求模型，结果回填表单，用户确认后保存。
- 保存：先写 memo，再注册/取消提醒；注册失败仍保存并提示。
- 详情顺序：计划时间、提醒时间、分类、优先级、完成时间、时区、创建时间。计划时间可直接修改/清除；已开启的提醒按新时间与偏移重排，过去或清除则取消。
- 显示提醒状态；手动新增自然语言识别保存后创建“自然语言识别：标题”会话，用户消息为原话，助手消息使用与 AI 新增相同的绿色结果卡。

### 5.4 清理与恢复

- 已过期/已完成可“一键清空”当前分类视图全部软删除并取消提醒；不受搜索词影响。
- 已完成恢复后仍为已完成；普通删除恢复回普通列表。回收站支持单条恢复、批量选择、永久删除；永久删除只允许 `deleted_at IS NOT NULL`，级联提醒但保留真实 `reminder_fires` 历史。

## 6. 便签

- 用于无时间的购物、想法、临时内容；支持分类、搜索、置顶、完成归档、复制、删除、拖拽。
- 卡片点按进入独立 `/notes/:id` 详情；删除图标位于卡片右上角，避免与底栏高频操作误触；底栏一排只保留置顶、完成（文字）和复制图标，无左滑删除、无 2 秒复制手势。
- 左上角便签图标打开“便签记录”浮层：细长行，按分类筛选，分已完成/已删除；已完成可进入详情、重启回普通列表或删除；已删除可恢复并保留原归档状态；清空已完成只移入已删除，仍可恢复。
- 已删除批量态只操作当前筛选可见集合，全选、删除均隔离普通/未选中项。
- 长按/四点拖动规则与备忘录一致。

## 7. 分类与外观

- 分类 CRUD、启用/停用、排序；删除时可转移至其他分类或置为未分类，绝不删除事项。
- 分类名称输入前显示当前/默认图标；点击图标弹出 72 个生活/学习/工作常用 emoji，并可在关闭旁通过“＋”收藏自定义单个 emoji；收藏项置顶并带删除角标，最多 36 个，预设仍保留。
- 外观：浅色/深色/跟随系统、主题色、紧凑/标准/舒适卡片高度、毛玻璃半径/模糊/通透度、头像预设或图片、导航排序/显隐、分类显示/排序。
- APP 图标三项：思维清单（默认）、蓝色备忘、霓虹日程；设置项显示真实缩略图，原生动态别名切换并保留历史选择。
- 全局玻璃视觉、统一不透明主题渐变的编辑/确认/备份/更新菜单；按钮和设置项有适度按压缩放；透明 `-webkit-tap-highlight-color`，不出现系统方形高亮。

## 8. 备忘录智能体与提示词

### 8.1 单一智能体

唯一 ID `builtin-general`，名称“备忘录智能体”。智能体绑定一个可切换的对话模型；设置中只展示职责、工作流程与模型选择，不提供多智能体和独立提示词页。旧智能体/提示词行保留兼容但不参与运行。

### 8.2 固定协议

模型只返回单个 JSON：

- `action`: `create/delete/update/query/chat/cancel_pending`，兼容 `revert_update`。
- create：标题、正文、分类名、`date_expr`（today/tomorrow/YYYY-MM-DD）、`time_expr`（HH:mm）、`repeat_rule`（`FREQ=DAILY/WEEKLY/MONTHLY` 或 null）、priority、scheduleRequested、三种互斥提醒分钟字段。模型不得返回时间戳或中文时间原串；“每天晚上五点接孩子”这类口语由模型提取首次日期/时刻与日、周、月频率，APP 建备忘录、注册原生重复任务并以同一操作 UUID 回读。
- delete/query：`target` 包含 query、terms、日期/时间/时段、kind auto/memo/note；支持候选序号与多选。
- update：旧事项 target 与新字段分离；支持标题、正文、分类、日期/时刻、提前/延后/从现在起分钟、优先级、完成/重启、提醒开关、清空 schedule/content/category；一次一条。
- 每次输出 `revert_previous` 布尔；模型理解撤回意图，APP 只按值调用安全回滚，不依赖固定关键词。
- 待补充上下文：下一轮合并字段；用户取消返回 `cancel_pending`。
- 不支持的重复规则（如每年、工作日、FREQ=YEARLY）、批量修改、清空全部不写业务并说明限制；候选列表“全部取消”属于多选删除，允许。已有提醒的重复频率可在备忘录卡片胶囊或编辑页修改。

### 8.3 时间理解

- 固定协议内置中文日期/钟点/半刻/差几分/相对时长/跨午夜/儿化/改口/取消与关提醒区别。
- 未写日期只给时刻默认 today；未写上下午时结合当前本地时间推断当天最近合理未来时刻（06:00～23:59）；一次性事项推断时间已过去仍返回 today，由 APP 追问而不擅自改明天。带合法 `repeat_rule` 的周期事项若解析出的首次时间已过，APP 按本地日历顺延到下一次未来周期（如 18:00 说“每天 17:00”得到明天 17:00），再创建与注册。
- 明确提前/延后/相对分钟由模型返回结构化整数；APP 另有 `applyExplicitAdvanceReminder` 对明确“提前/提早/早 N + 提醒”中文时长做确定性兜底并清除 title/content 泄漏。
- 日程有 date/time 或明确提醒语义、或 `remind_in_minutes` 时创建备忘录；纯内容进入便签。明确要求安排但缺时间则追问。

### 8.4 执行与结果

- `assistant_operations` 保存 planned/awaiting_input/succeeded/failed/cancelled；候选和 updateArgs 持久化；APP 解析时间、校验过去/互斥/分类、执行 Service、回读验证。
- 创建写 memo 或便签，验证 ID/字段/operation ID；重复相同安排返回“已存在”不重复插入。
- 删除按语义候选；多条列可选，唯一直接软删除；完成、删除、关提醒语义分开。
- 修改保存 before/reminderBefore/updatePatch；安全撤销只恢复本次 AI 改过字段并重排提醒，不覆盖后续无关手动修改。
- 结果卡由 APP 回读数据生成：新增绿、修改黄、删除红、重复/撤回中性；新增卡重点展示计划/提醒时间与提前/延后胶囊，不显示添加时间。
- 修改成功默认立即生效，不再提供确认按钮；修改卡底部只提供黄色“撤回本次修改”，点击后安全回滚并更新原卡 reverted。按钮只在修改成功后显示 5 秒并自动隐藏；隐藏由操作时间计算，重开历史会话不会让过期按钮重新出现。仅最近一条待处理修改卡可显示按钮，旧版 confirmed 卡片仅兼容读取。状态在 `ai_messages.metadata`，不进入模型上下文。
- 普通问答、追问、失败保持文字气泡；回复完成按钮出现后聊天区按最终高度贴底，键盘弹出也贴底。

### 8.5 提示词与远程补丁

- 固定协议与硬规则永远内置、优先级最高；个性提示词可本地定制，远程文件仅补丁，不得覆盖协议。
- `prompts/memo-agent.json` 当前个性版本 `2026.12.26.2`；JSON `{version,updatedAt,prompt}` 或纯文本/Markdown，≤20,000 字符。
- 冷启动/回前台后台拉取，10 秒超时、15 秒节流、单请求；记录成功版本/文件时间/拉取时间或失败原因，不弹窗、不清除最近成功缓存。
- 来源兜底：最近成功远程（启用时）→ 本地自定义 → 内置默认；HTTPS 可配代理前缀或 `{url}` 模板。

## 9. 模型与语音输入

- 模型配置分“对话模型（必配）”和“语音识别模型（语音输入必配）”；`purpose=chat/speech` 独立默认/启停/Key。
- 模型配置支持 OpenAI 兼容接口与 27 个品牌 SVG。厂商模板只提供品牌、接口协议和默认 Base URL，不再内置或回退静态模型名；新增对话/语音模型时先填写 API Key，再点“刷新可用模型”读取厂商 `/models` 的当前结果并选择具体模型，刷新失败显示原因而不展示已弃用的预置名称。确有特殊兼容接口时仍可手动填写模型 ID。
- AI 助手模型下拉只列已配置模型自身和本次在线刷新得到的当前具体模型，不注入内置预置；未配置/无 Key 时红字提示不可用但可手动添加备忘录。
- 语音模型提供 OpenAI、硅基流动、智谱 GLM-ASR、Z.ai、Groq 与自定义 Whisper 兼容接口；同样通过填写 Key 后刷新当前模型目录，另可配置最长 30/60/120 秒与识别语言。
- 语音图标在 AI 输入框前；未配置时点击才提示、不点不提示。录音由原生 AudioRecord 在内存生成临时 WAV，停止后上传配置的语音服务，转写文字先保存为普通用户消息再交智能体；音频不落盘、不进历史/备份。
- 手动新增页只提供文字“识别自然语言”输入条，不录音。

## 10. 闹钟与原生提醒

- reminder 与 active memo 1:1；保存顺序：memo → 检查能力 → 原生 register → 回读 status/notificationId；失败写 failed 保留 memo。
- Android 注册硬条件为精确闹钟能力；通知只影响通知/全屏体验。原生 `setAlarmClock`；BOOT_COMPLETED、TIME_SET、TIMEZONE_CHANGED、DATE_CHANGED 由 `ReminderRescheduleReceiver` 读 SharedPreferences 重排。
- `ReminderRingService` 前台媒体播放服务使用系统默认闹钟铃声/震动，支持一次或连续三次、间隔和声音/震动模式；全屏 Activity 关闭/取消同步停铃。
- `reminder.repeat_rule` 支持 `FREQ=DAILY`（每天）、`FREQ=WEEKLY`（每周）、`FREQ=MONTHLY`（每月）；月重复在内部保存 `FREQ=MONTHLY;BYMONTHDAY=N` 固定首次日号，保证 1/31→2/28→3/31 不漂移，UI 统一归一为“每月”。首次触发必须晚于当前时间；每次完成本轮一次/三次响铃后，原生 Receiver 按原计划时刻推进下一次并继续以同一 ID 注册 AlarmClock，历史按真实触发逐条写入 `reminder_fires`，同步回 SQLite 后保持 scheduled。
- 卡片显示“一次/三次”可下单卡锁定；次数胶囊沿用备忘录频率胶囊的紫蓝渐变、圆角、右侧下拉箭头和同款不透明渐变菜单，当前项以紫色高亮。显式单独选择后胶囊加深并带轻微阴影表示锁定，关闭菜单后保持该风格；显式1/3跨重排/重启/备份保持。
- 状态：未来 scheduled=待提醒蓝；真实回传 triggered=已提醒红；人为 cancelled=已关闭黑；到点尚未回传=待确认琥珀；failed=未注册；不设“已过期”正式状态。
- 左上角闹钟记录按已提醒/已关闭/待确认/未注册分组；已提醒单条删除/清空只删历史。
- 进入闹钟页先 sync 真实回传并并行显示设置/卡片/历史/权限；后台单飞 reconcile 仅补缺行与 failed。已有 scheduled 由原生/冷启动重排维护；备份恢复和权限返回才 includeScheduled 全量重建。
- 闹钟设置：默认开启/关闭、声音+震动/仅声音/仅震动/静音、默认一次/三次、连续间隔 1/3/5/10 分钟、原生提醒说明、权限入口。
- 卡片喇叭开关只对未删除、未完成；开启要求未来计划时间并注册，关闭 cancelled 且从主列表隐藏。开启状态下附带 reminder 频率下拉；关闭后隐藏。已过期卡片即使旧 reminder 行仍为 scheduled，也只显示关闭喇叭并沿用“已过期不可开启”提示。

## 11. 备份、恢复、WebDAV 与初始化

### 11.1 配置/数据分区

- 配置备份 `aimemo-config`：偏好（主题/主题色/玻璃/头像/导航/分类显示/onboarding）、APP 图标、`CONFIG_SETTING_KEYS` 白名单（本地目录、备份自动化、闹钟、分类自定义图标、语音、WebDAV 脱敏元数据、远程提示词配置、分类权重、撤销窗口、手动排序、更新加速器）；不含业务、API Key、WebDAV密码、更新运行状态。
- 数据备份 `aimemo-data`：`category,memo,reminder,reminder_fires,category_suggestions,ai_conversations,ai_messages,operation_logs,quick_notes,usage_events,assistant_operations`；不覆盖设置、模型、智能体、提示词版本和偏好。
- 两端均有 SHA-256；手动画像/配置可设 ≥6 位密码用 PBKDF2 + AES-256-GCM。恢复自动识别 scope，错误入口拒绝，旧 `format_version=1` 全量仅数据入口兼容。
- 数据恢复单事务替换，恢复前取消旧原生任务，恢复后 reconcile 重注册未来提醒。

### 11.2 备份设置与模式

- “备份配置”位于备份页顶部，折叠标题左置右向 chevron，展开向下；包含本地目录（默认 `AI-Memo`，Downloads 下1～6级安全子目录）与 WebDAV。
- 页签切换“配置备份与恢复 / 数据备份与恢复”；各自三种模式：手动、定时（每小时/每日/每周）、自动（配置改动/数据改动后约2.5秒去抖，30秒轮询与启动/回前台补做）。
- 每 scope 独立选择本地/WebDAV 目标；WebDAV 必须配置完整且连接成功才可勾选，未连通灰显并提示原因。
- 导出/上传成功3秒自动消失；非成功和自动失败/部分完成可手动关闭。失败明细区分 local/webdav/prepare、模式与系统原因。
- 本地文件名 `ai-memo-config|data-YYYYMMDD-HHmmss[-encrypted].json`，MediaStore 写 `Download/<目录>/`；WebDAV 原生 OkHttp PROPFIND/MKCOL/PUT/GET/DELETE/MOVE，恢复先列同 scope 文件、选择后确认。

### 11.3 配置/数据初始化

- 入口位于备份页底部“重置与初始化”，两项都需5秒倒计时且倒计时结束再手动确认，可取消、离开页面清理。
- 配置初始化：删除 WebDAV密码与所有模型 API Key；删除提示词版本并清空自定义/智能体绑定与高级参数；删除所有 app_settings、重载内置智能体；写回默认偏好但保留 onboarding 状态；默认 `brain` 图标、分类筛选回全部。业务数据保留。
- 数据初始化：先取消全部原生提醒，任一取消失败则不清库；事务清空 DATA_TABLES 11 表、清空 triggered 队列和分类筛选；配置、模型、密钥、图标、偏好、备份文件保留。
- 初始化用原始驱动绕过 BackupChangeDriver，避免触发自动备份。

## 12. 应用更新与 GitHub Release

- 仓库 `wangshui898/AI-Memo` 为公开仓库。`main` 分支每次 push 自动执行签名构建、生成 `update.json` 并创建 `v<versionName>` 正式 Release（`--latest`），无需手动打 Release；手动 `workflow_dispatch` 的 `publish_release` 默认 true，可填写 `release_notes`、勾选 `major_update` 或显式关闭发布只做验证。仓库提交标题统一用简体中文概括本次改动，工作流从上一个正式版本 tag 到当前 HEAD 的非合并提交生成 `- 中文摘要` 列表，作为 Release notes、`update.json.notes` 及 APP 更新卡中显示的更新内容；手动 `release_notes` 优先。
- **重大更新参数**：提交说明正文单独一行写 `重大更新: true`（也兼容 `重大更新: 是`、`Major-Update: true`，或标题以 `[重大更新]` 开头），或手动 workflow_dispatch 勾选 `major_update`，发布脚本才把 `update.json.majorUpdate` 写成 true；缺省与所有常规提交均为 false。普通版本默认只允许用户进入设置手动检查，不会主动弹窗。
- 构建后始终复制 `build-output/AI-Memo_v<versionName>.apk`；Artifact 内 APK 即版本化文件。发布时脚本计算 size/SHA-256、生成包含 `versionCode/versionName/apkFile/sha256/size/publishedAt/notes/majorUpdate` 的 `update.json` 与 `release/release-notes.md`，`gh release create --notes-file` 上传版本化 APK 与清单；同一 commit 重跑因 `run_attempt` 递增也拥有不同版本号。
- App 版本：`versionName=主.次.<run>[.<attempt>]`，`versionCode=run*1000+attempt`。
- 设置最后一项“关于 AI-Memo”：App 图标、当前版本/构建、检查更新（说明只留“从 GitHub Release 获取正式版本”）、结果、取消/继续安装、加速器配置。发现新版本后弹出居中大卡片，卡内同时显示当前→最新版本、APK 大小和可滚动更新内容；**检查完成时只显示版本与更新内容，不显示进度框或说明文字，点击“下载并安装更新”后才出现百分比进度条、已下载/总量**。关闭后可从小型更新摘要重新打开。
- 全局 `UpdateDialog` 同时承载手动检查和重大更新自动弹窗。重大更新在原生 APP 启动及回前台时静默检查（5分钟节流、单飞）：`majorUpdate=false` 完全不弹；仅 `available && majorUpdate=true` 且未处于忽略期时自动打开，标题显示“重要更新”。右上角关闭只关闭当前弹窗，下次启动/回前台仍可提醒；当次处于可更新状态时底栏提供“7天内不再提醒”，把 `update.major_snooze_until=Now+7天` 写入运行时设置并关闭，期间所有自动重大更新提醒静默；正常手动检查仍可查看。
- 检查读取 `releases/latest/download/update.json`，严格验证 versionCode/versionName/apkFile/size/SHA/time、`majorUpdate` 为可选布尔值、APK 文件名与版本一致后再判断更新；旧清单缺省 `majorUpdate=false`，非布尔值拒绝。整数 versionCode 比较。清单必须先行校验，不能先下载大型 APK 再判断版本；APK 本身仍在流式下载中计算大小与 SHA-256，完整下载后最终核验。加速器默认 `https://ghproxy.com/`，自定义 HTTPS 前缀优先；检查时加速 URL 与 GitHub 官方 URL **并行请求，首个有效清单立即返回**，互不等待。清单使用独立短超时 OkHttpClient（连接4秒/读取7秒），APK 下载仍保持长超时客户端；APK URL 由 repo+tag+filename 构造。
- `useUpdateStore` 全局持有状态并持久化到 `app_settings['update.state.v1']`；切页后台继续，返回/重启恢复，中断任务提示重试。
- 清单请求和 APK 下载全部使用 OkHttp `enqueue` 异步回调并在主线程投递进度/结果，禁止占用 Capacitor 共享原生桥线程；因此检查/下载期间闹钟、便签及其他 SQLite 原生调用保持响应。下载到私有 `cacheDir/updates`，支持进度事件、取消、Content-Length/实际大小/SHA 校验；安装前验证缓存路径、APK 包名和更高 versionCode。下载失败保留版本卡并支持重新下载。
- 首次无未知来源权限时打开系统设置，授权后返回点击继续安装；授权完成时 FileProvider 调起系统安装器，随后 `finishAndRemoveTask` 关闭旧版 APP 任务，避免旧页面停留。用户按系统确认安装后重新打开即为新版本；新版本启动会对比本机 versionCode 与持久化清单，并清除已经过期的“发现新版本”提示。普通 App 不能绕过系统确认，相同签名升级保留数据。

## 13. 权限、隐私与安全

- 申请/检查：通知、精确闹钟、全屏通知、忽略电池优化、麦克风、安装未知应用。权限按功能触发，不胁迫；注册失败给出具体原因。
- API Key 和 WebDAV 密码存 Android SecureStorage/Keystore；普通备份不含密钥；日志/错误不输出密钥。
- 模型/语音服务会收到必要文本/临时音频；具体由用户配置的厂商处理。应用不接入系统日历读写、不上传联系人/文件。
- 更新仅 HTTPS，清单与 APK 双重校验，最终由 Android 包签名验证。

## 14. 当前自动化与外部验收

已自动验证：类型检查；29 个测试文件161用例；Vite 生产构建；Capacitor 同步。主要覆盖：数据库迁移 v1-v15、备份隔离/恢复/自动化、分类/统计/清理、语音/模型/无预置目录刷新/对话协议/修改撤回与5秒窗口/AI卡片、提醒日周月推进/月末锚点/频率标签与切换/reconcile、系统返回与双击退出窗口、拖拽让位、初始化、更新清单并发竞速/回退/持久化/失败重试/升级清旧状态、重大更新默认静默/自动弹窗/关闭/7天忽略及过期恢复、Memo 排序、版本与发布说明脚本。

必须在 GitHub Runner/真机/真实账号验收：签名 APK/Release/Artifact 内部名；Java 原生插件编译；真实模型语义稳定性与账号连通性；云端语音转写；系统精确闹钟/全屏通知/铃声/三次间隔/重启/时区/厂商后台限制；WebDAV 真实服务器；未知来源授权与 APK 覆盖安装；更新加速器网络可用性；不同厂商 IME 与真机视觉触控。

## 15. 从零重建顺序

1. 初始化 Vue3/TS/Vite/Capacitor，建立 Pinia、Router 四页签和统一玻璃样式变量。
2. 建 SQLite Driver、迁移 v1-v15、ServiceRegistry、设置/分类/操作日志/备忘录/便签。
3. 实现备忘录、便签、分类、统计全部手动页面与手势/键盘/响应式交互。
4. 实现模型配置、SecureStorage、单一智能体固定协议、TimeParser、操作账本、结果卡、修改/撤销和远程提示词。
5. 实现原生提醒、响铃前台服务、全屏 Activity、权限设置、闹钟页和卡片喇叭/次数。
6. 实现配置/数据分区备份、加密、MediaStore、WebDAV 桥、自动备份、初始化。
7. 实现 GitHub Actions 签名构建、版本化 Artifact、Release/update.json、AppUpdater 原生桥和关于页后台持久化更新。
8. 跑全量自动化；真机逐项验收；每次配置/协议/结构变化同步所有工程文档。

## 16. 明确限制

- AI 创建支持每天、每周、每月重复提醒；不支持每年/工作日等高级 RRULE、AI 批量修改、AI 修改已有重复规则或清空全部，频率调整走卡片下拉或编辑页。
- 不写入手机厂商自带时钟、不读系统日历。
- 更新不能静默安装，必须由系统安装器确认。
- GitHub Release 方案适合开源/独立 APK 分发；若仓库转私有，需要另设公开 Release、HTTPS 镜像或更换分发后端。
- 远程提示词是概率模型的轻量补丁，硬规则必须进入内置协议和测试。
