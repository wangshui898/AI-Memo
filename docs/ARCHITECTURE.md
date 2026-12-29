# AI-Memo 架构基线

> 当前架构；与 [V5.0 产品与开发基线](requirements/AI智能备忘录产品与开发基线v5.0.md) 配套。

## 1. 分层

```text
Vue Views / Components
  ↓ Pinia stores、native bridges
ServiceRegistry（业务唯一入口）
  ↓ SqliteDriver / BackupChangeDriver
SQLite（Android CapacitorDriver / 浏览器 SQL.js）

View/Service → OkHttp/Android 原生插件 → AlarmManager、通知、铃声、WebDAV、更新安装
```

- `src/views/` 页面；`src/components/` 可复用 UI；`src/stores/` 页面/全局状态。
- `createServices(driver)` 创建全部 Service。生产启动使用 SQLite 驱动并包一层 `BackupChangeDriver`，把业务/配置写入通知自动备份；初始化服务使用原始驱动避免自我触发。
- `src/services/runtime.ts` 保存唯一 ServiceRegistry；UI 不直接拼写业务数据库。
- 原生插件注册于 `MainActivity.onCreate`：SecureStorage、NativeReminder、SpeechRecognizer（兼容保留）、AudioRecorder、DynamicIcon、SystemUi、WebDav、LocalBackup、AppUpdater。

## 2. 数据与迁移

最新 schema v15。SQLite 保存 16 张业务/配置表：

- 内容：`category`、`memo`、`quick_notes`、`reminder`、`reminder_fires`、`category_suggestions`。
- AI：`ai_models`、`ai_agents`、`ai_prompts`、`ai_prompt_versions`、`ai_conversations`、`ai_messages`、`assistant_operations`、`operation_logs`、`usage_events`。
- 设置：`app_settings`。

关键列：memo 的 pinned/deleted/sort/assistantOperation/remindBefore/remindAfter；quick_notes 的 archived/deleted/category/pinned/sort；reminder ring_count；ai_messages metadata。时间戳 UTC 毫秒。

迁移：v1 核心表；v2 分类建议外键；v3 便签；v4 usage；v5-v8 置顶/归档/排序/软删除；v9 AI operation；v10 真实提醒历史；v11 模型 purpose；v12 提醒偏移；v13 ring_count；v14 便签分类；v15 消息 metadata。

`DATA_TABLES` 固定为 11 张业务隔离表，供数据备份与数据初始化共用：`category,memo,reminder,reminder_fires,category_suggestions,ai_conversations,ai_messages,operation_logs,quick_notes,usage_events,assistant_operations`。

## 3. 业务服务

- Memo/QuickNote/Category：CRUD、搜索/筛选、软删除/恢复/永久删除、置顶/排序、完成/归档、统计。
- OperationService：手动操作 before/after 与撤销窗口。
- ClassificationService：关键词/模型/规则融合与倒计时建议；中等置信度不强制归类。
- ReminderService：schedule/cancel/list/listCards/setRingCount/setRepeatRule/reconcile/reconfigure/syncTriggered/history/permission；Memo 列表同时回读 `r.repeat_rule` 供卡片频率胶囊展示。
- BackupService：配置/数据 scope 导出、SHA-256、可选 PBKDF2/AES-GCM、旧全量兼容、恢复后提醒重排。
- BackupAutomationService：手动/定时/自动三模式，按 scope 与 target 运行；`BackupChangeDriver` 产生 config/data 改动信号。
- InitializationService：配置/数据初始化，原生闹钟取消失败保护。
- Model/Agent/Prompt/Conversation：模型配置、单智能体、提示词版本/远程缓存、会话。`DefaultModelService` 只从厂商 `/models` 获取目录；`fetchAvailableModelsForDraft` 支持新增表单在密钥尚未入库前即时刷新，失败返回空模型列表，不再合并应用预置模型名。
- SpeechInputService：临时 WAV 上传配置的云端转写服务。
- UpdateService：清单校验、加速器/官方回退、原生下载/安装编排。

## 4. AI 协议与执行

### 4.1 输入

`ChatService.send` 解析唯一智能体和模型。`buildAssistantSystemPrompt` 固定顺序：只读 APP 协议 → 可编辑个性提示词 → 运行时当前时间/时区/分类/待补充/现有事项。

协议只返回 JSON：action、title、content、category_name、date_expr、time_expr、重复规则、priority、scheduleRequested、三种互斥提醒分钟、revert_previous、status、reminderAction、clear_fields、target、candidate index(es)、reply。模型返回 timestamp/scheduled_at 会直接被解析器拒绝。

### 4.2 时间

`TimeParser` 接收 today/tomorrow/YYYY-MM-DD + HH:mm，以运行时 now/时区输出 UTC 毫秒；过去时间返回 clarification。`reminderTriggerAt(scheduledAt,before,after)` 统一计算真实触发。`applyExplicitAdvanceReminder` 对明确提前提醒口语做确定性纠错。

### 4.3 事务边界

每次操作在 `assistant_operations` 持状态：planned/awaiting_input/succeeded/failed/cancelled。pending payload 保存累计参数、updateArgs、候选或已选目标。

- create：日程→memo；纯内容→quick_note；合法 `FREQ=HOURLY/DAILY/WEEKLY/MONTHLY` 与首次时间一起进入 TimeParser/操作账本，首次已过时由 `firstFutureReminderOccurrence` 按小时/日/周/月顺延到最近未来周期；同标题/同时间或同标题正文去重；回读 operation ID 与字段。
- delete：语义候选解析，唯一软删除；多条持久化候选并按序号/多选；完成/删除/关提醒语义分开。
- update：旧目标与新值分离；可改标题/正文/分类/日期时刻/提醒/优先级/状态；只保留明确改动字段；回读并同步提醒。
- revert：`revert_previous` 由模型语义判断；`revertLatestUpdate` 仅恢复本次 updatePatch 与提醒快照。
- query：原子筛选、排序、分页；chat/cancel_pending 不写业务。

### 4.4 结果卡

`AssistantActionCard` 仅由 APP 回读构造。create 绿、update 黄、delete 红、duplicate/reverted 中性。字段含 title/content/plan/reminder/offset/repeatRule/changes/reminderStatus/notice。metadata v15 存卡与 feedback；新修改成功后默认立即生效，只提供黄色“撤回本次修改”，由 `isAssistantUndoVisible` 按 `occurredAt+5000ms` 判定，5 秒后自动隐藏且重开历史不复现；撤回走安全回滚并更新原消息；旧 confirmed 元数据只兼容读取。

## 5. 原生提醒

- `ReminderService.schedule` 先写 memo，再调用 NativeReminder；原生校验精确闹钟权限，`setAlarmClock` + PendingIntent。失败写 failed 并抛明确错误。
- `NativeReminderPlugin` SharedPreferences 保存任务参数；`ReminderReceiver` 到点先校验待触发元数据仍存在，再启动全屏通知与 `ReminderRingService`，按一次/三次和间隔/声音/震动执行，完成后回传 triggered ID。若带 repeatRule，完成本轮最后一声后按 Calendar 推动下一次并继续注册；`ReminderRescheduler.nextTriggerTime` 支持 HOUR_OF_DAY+1、DAY_OF_YEAR+1、WEEK_OF_YEAR+1 与月重复，月规则携带 `BYMONTHDAY` 锚点在短月钳制到月末并在后续月恢复原日号；`syncTriggered` 跳过 cancelled/completed，把真实一次记入 `reminder_fires`，周期项 SQLite 行仍为 scheduled 并推进 remind_at。
- `ReminderRescheduler` 在开机/时间/时区/日期广播和冷启动 `rescheduleStored` 重排；已过点且有 repeatRule 的任务顺延，已过点的一次性残留直接 cancel PendingIntent 并删除 SharedPreferences 元数据。
- `NativeReminderPlugin.cancel` 先 cancel AlarmManager，再 `commit()` 同步删除任务及 triggered 队列中的同 ID，停止铃声并取消通知。`MemoStore.toggleMemoAlarm` 对已 scheduled 的任务始终先取消，不经过过期判断；只有关闭后才校验能否开启。周期任务关闭后重新开启时由 `firstFutureReminderOccurrence` 取最近未来时间，一次性过期任务拒绝开启。
- `ReminderService.reconcile` 常规只补无 reminder 行或 failed；`includeScheduled` 仅用于备份恢复和权限返回。确保 scheduled 不重复注册造成进页卡顿。`setRepeatRule` 只修改 scheduled 任务，保留原 remind_at/ringCount 并重新注册。
- 闹钟页先显示设置/卡片/历史/权限，后台单飞 reconcile；主列表 JOIN memo active/not deleted。状态不设“已过期”：pending/reminded/closed/unconfirmed/failed。

## 6. 原生语音与模型

- API Key：`model_api_key:<modelId>` 存 SecureStorage；WebDAV 密码 `webdav.password`。
- AudioRecorder 内存 PCM→WAV base64，SpeechInputService 使用配置 speech 模型 multipart 请求；不写文件。
- 转写文字先作为普通 user message 持久化，再交唯一智能体。

## 7. 文件与原生桥

- 本地备份：LocalBackupPlugin MediaStore 写 Downloads/<配置目录>；WebDavPlugin OkHttp 支持 PROPFIND/MKCOL/PUT/GET/DELETE/MOVE，默认 remoteDir `ai-memo`。
- 配置备份白名单见 `CONFIG_SETTING_KEYS`；`update.state.v1` 与 `update.major_snooze_until` 是运行状态，不进备份，配置初始化清空后自然恢复默认手动行为。
- FileProvider authority `${applicationId}.fileprovider`，cache-path 包含更新 APK/临时文件。

## 8. 更新

- `.github/workflows/android-build.yml` 在 `main` push 时自动生成版本化 APK、`update.json`、`release-notes.md` 与 `v<versionName>` Release；checkout 取完整历史/tag，将上一 `v*` tag 到 HEAD 的非合并提交完整消息交给 `scripts/releaseNotes.mjs`：每个提交优先提取正文里的 `1. 2. 3.`/`1、2、`/短横线条目并连续重排；某提交缺少正文条目时该项用提交标题，全部为空才用版本说明兜底。手动 dispatch 可通过 `release_notes` 覆盖、`major_update` 标重大更新或 `publish_release` 关闭发布。重大更新参数也可由提交正文的 `重大更新: true/是`、`Major-Update: true` 或标题 `[重大更新]` 触发。`releaseMetadata.mjs` 生成 `AI-Memo_v<versionName>.apk`、`update.json` 与 `release-notes.md`；字段 versionCode/versionName/apkFile/sha256/size/publishedAt/notes/majorUpdate。
- `DefaultUpdateService` 默认 ghproxy、配置优先；官方 manifest `releases/latest/download/update.json`；检查时加速源与官方源并行，首个通过 `parseUpdateManifest` 校验的结果即返回，慢/失败源不阻塞。APK URL 由 repo+tag+file 构造。
- `useUpdateStore` 全局后台状态并持久化 `update.state.v1`；中断状态 hydrate 成可重试反馈，`reconcileInstalled` 在已安装 versionCode 追平清单后清除旧弹窗/错误，下载失败可由 error 状态重试。普通检查不持久化弹窗展开状态，重进关于页只更新摘要；`checkMajorUpdateOnLaunch` 在原生启动/回前台静默检查（5分钟节流、单飞），只有 `available && majorUpdate && !snooze` 才设置 `dialogKind='major'` 并打开全局弹窗。`snoozeMajorUpdate` 写 `update.major_snooze_until=Now+7天` 并关闭；`dialogOpen/dialogKind` 只存在内存。
- `AboutPanel` 负责版本、检查、持久化摘要与加速器；全局 `UpdateDialog` 负责手动/重大更新共用大卡。`phase=available` 时只渲染版本路线和更新内容，不渲染进度框；`phase` 进入 downloading/ready/installing/permission/installer/error 后才显示进度条，进度区只留字节数，不再输出准备下载说明。重大更新可点右上角仅关本次，或点“7天内不再提醒”；返回键等同普通关闭。
- AppUpdaterPlugin fetch/download 均采用 OkHttp 异步 `enqueue`，网络回调不占 Capacitor 原生桥线程，JS 进度/结果统一投递 Android 主线程；manifestClient 短超时（连接4s/读取7s），下载 client 保持连接15s/读取60s；expectedSize 用 `call.getData().optLong` 兼容小整数 Integer/Long。下载先写 `.part`，边写边算 SHA-256，最终校验长度与摘要后改名；安装预检后 FileProvider 启动系统安装器；成功启动后主线程 `finishAndRemoveTask` 关闭旧 APP，新版本重启自动清旧提示。

## 9. UI 交互不变量

- 底部安全区由 WebView env + 原生 SystemUi 顶部 padding 共同保障；键盘打开隐藏底栏并取消底部预留。
- 卡片拖动：主体 600ms 长按，四点 180ms；确认前 8px 移动让滚动，确认后 4px 起步；排序模式禁用拖拽。
- 所有菜单关闭第一击由遮罩/根 click capture 完整消费；避免 pointerdown 先删遮罩造成 click 穿透。
- AI 聊天自动贴底：按钮 footer 出现后按最终高度 nextTick+RAF；键盘 resize 同步 visualViewport。
- Memo 卡片：无正文摘要/创建时间；红字偏移在标题下；淡蓝双时间卡；删除在右上角末位；正常流底栏分类/优先级 + 频率胶囊/喇叭/完成，完成最右。频率胶囊只要 reminder 行存在就显示；trigger 与 `.complete-button` 共用浅绿透明底 `rgba(16,155,128,.1)`、绿边框 `.32`、文字 `#0f9b82`、min-height27、font-weight650，无 linear-gradient、无 inset 白高光；open 只加深同色底 `.16`，菜单 active 使用同色浅绿；深色同为浅绿透明胶囊。alarm 未 scheduled/已过期时以 inactive 灰色禁用但保留布局。`cancelled && repeatRule===null` 时仅喇叭锁定禁用；周期已关闭时喇叭仍可交给 store 顺延恢复。过期 scheduled 点击先撤销旧原生任务再显示 body Portal toast（z72、约2.6秒）。
- Memo 详情：标题 h2 作为 `overflow:hidden; flex:1; min-width:0` 固定视口，右侧 `title-row-actions` z2/flex:none 顺序为分类胶囊、30px 响铃按钮、待办/已完成徽标；标题行与正文框同类，使用白色/淡蓝半透明浅底 `rgba(255,255,255,.38)→rgba(244,248,255,.24)`、`rgba(79,110,247,.1)`细边框、15px圆角，无多色渐变与内阴影；`padding:3px 6px`、`align-items:center`，高度由标题字号与右侧操作中较高者决定。正文面在下方 `min-height:78px` 保持约 2–3 行。标题编辑态换行独占整行，标题/正文进入白底蓝框 input/textarea，旁边同时有取消和保存。`document.pointerdown` 捕获阶段比较 `.title-editor/.content-editor`，外部点击取消草稿；返回键与 Esc 同样取消，只有保存/回车调用 `memoStore.updateMemo`。优先级自绘下拉，旧 `/memo/:id/edit` 只重定向详情。`alarmActive` 时显示计划/提醒等宽渐变卡，计划使用 🕒、提醒使用 ⏰，提醒偏移保持红字。每条为 31px 左箭头 + `minmax(0,1fr)` 时间壳 + 31px 右箭头；计划箭头 ±15 分钟改 `scheduledAt`，提醒箭头 ±15 分钟经 `shiftReminderOffset` 移动实际提醒并跨提前/延后零点；每次修改按 repeatRule 取未来触发时间并重排原生任务。
- `GlassDateTimePicker` 时间区为小时/分钟两个 `wheel-column`：`scroll-snap-type:y mandatory`、固定选中带，已移除小时/分钟加减按钮与顶部标签。`wheelTargets` WeakMap 记录程序定位 token 与260ms截止时间；`centerWheel` 不再使用 `index×34`，而是读取滚轮容器与目标 option 的 `getBoundingClientRect()`，按两者真实中心的差值加到当前 scrollTop 后 `scrollTo`，并在 rAF、50/130/220ms 重复 pin；`closestWheelIndex` 同样遍历各 option 的真实中心并调用 `closestIndexToValue` 找离选中带最近的项，`syncHourWheel/syncMinuteWheel` 在保护期忽略 scroll 回写。因此字体缩放、WebView 文本缩放或非恒定条目高度下，设置15仍视觉居中15，确认后保存相同时间。底部快捷档由 `exactMinutePreset(minute)` 返回严格匹配的 0/15/30/45 或 null，13/26/39 不高亮任何档位。
- 闹钟次数：闹钟页一次/三次胶囊独立使用紫蓝渐变、右侧 chevron、同款不透明渐变菜单；锁定项增强渐变/阴影，Teleport 遮罩保证首击只关闭菜单。`status=triggered` 后按钮加 `disabled-reminded` 并 disabled，置灰不可点；菜单若正展开随状态刷新自动关闭。
- 便签详情：`.note-editor-card` 以玻璃外层、独立标题面和正文纸面形成层级；标题与右侧分类/状态/复制按钮共用 `.title-row` 的白色/淡蓝半透明浅底（白.42→淡蓝.26→淡紫.22）、`rgba(79,110,247,.1)`细边框和15px圆角，无多色卡片渐变/内阴影；`padding:3px 6px`、`align-items:center`，高度随主题文字和操作按钮自适应且不延伸到正文。正常记录点击主题/正文进入白底蓝框 inline editor，标题编辑器同时有取消/保存；外部 `pointerdown`、返回键、Esc 与取消均只丢草稿，不落库。分类用标题右侧自绘下拉，顶部状态徽标右侧保留复制图标，底部在删除前新增“复制”按钮。`deletedAt`/`archivedAt` 非空详情只读，已删除记录可加载并提供恢复；记录浮层中 completed/deleted 非批量行均调用 `openDetail` 预览。
- 字体体系：偏好保存 `fontSizes: {title,heading,body,control,caption}`，默认均100，范围85–125、5为步长并由 `normalizeFontScale` 夹取；`apply()` 写 `--font-scale-*` 为小数倍率。全应用所有 `font-size` 均写成 `calc(<原px> * var(--font-scale-*))`：≥20 归 title，16–19.9 归 heading，14–15.9 归 body，>11–13.9 归 control，≤11 归 caption。AppearancePanel 为每类提供减/滑块/加、百分比与恢复默认，写入 localStorage 并随配置备份。默认基础层级重新协调：正文14、全局页面标题22、弹窗标题18、设置页标题20、设置项14、卡片标题14–15；备忘录详情页眉20/主题18/正文13/内容框68/卡片padding14，便签详情页眉20/主题18/正文13.5/正文面136/卡片padding15-14-13，操作按钮统一40px。
- 外观折叠：`AppearancePanel` 仅保留外观职责，四个 `.appearance-fold` 原生 `<details>` 无 `open` 属性，默认全部收起；顺序为主题配置、字体大小、分类排序、底部导航。`summary` 左侧先放 `.fold-chevron`，`[open]` 时 `rotate(90deg)`，其后图标、标题与动态摘要（主题/卡片高度、五类字体说明、分类数、可见导航数）。`fold-body` 以分隔线和 padding 向下展开，复用原主题配置、字体滑块、分类排序和导航显示控制。五类字体说明明确包含设置页标题、设置分组、设置项名称、设置选项/输入/下拉、设置说明，使设置页全部文字随对应类别变化。
- 字号自适应：凡同时声明文字大小与固定 `height` 的样式块均改为 `min-height:<原值>;height:auto`；卡片和列表主体本身只靠 padding/min-height。`.stat-card` 使用 `min-width:100px;width:auto;min-height:36px;height:auto`，TopBar 搜索框和 BottomNav 也使用最小高度。图标、圆点、进度条、滚轮条目/选中带等无文字几何仍可固定。
- 备份/初始化页面：说明文字只保留目录名、连接状态、模式、文件名和必要动态反馈；备份配置、本地目录、WebDAV、备份模式/位置、本地/WebDAV 操作、初始化标题与两张初始化卡的静态说明统一替换为 `SettingInfo`。
- 设置说明：全局 `SettingInfo.vue` 为标题后 21px 圆形说明按钮，点击按按钮 rect 计算 fixed 浮层位置/宽度/最大高度；Teleport 透明遮罩 z80、说明卡 z81，支持滚动、外部首击、resize/scroll/系统返回关闭，深色模式与减少动态效果适配。该组件已用于闹钟、备份恢复、初始化、模型、智能体、关于、权限、头像、APP 图标、分类等静态说明；动态结果与错误保持可见。
- `SettingsView` 当前顺序固定为：头像 → 分类 → 外观 → 模型 → 智能体 → 闹钟 → APP 图标 → 备份与恢复 → 统计 → 权限 → 关于；即闹钟紧邻 APP 图标上方、备份恢复紧邻统计上方。
- 模型配置卡片：`ModelManager` 的 `.model-row` 不再被 `SettingsView` 的通用分隔线规则抹平，改为紧凑蓝紫青渐变玻璃卡，只保留标题区、当前模型下拉+图标刷新的一行和操作按钮一排。`model-select-trigger/menu/option` 实现自绘不透明渐变下拉与勾选项；`model-select-dismiss` Teleport 到 body，活动卡 z46 保证菜单可见且首击只收起。手动 `refreshModels` 的返回数量、失败与 `testConnection` 结果统一经固定定位 `model-toast` 轻提示约2.6秒，自动后台目录刷新不弹提示。
- Android 返回：Confirm/弹层/下拉/历史抽屉先行消费；其余按 vue-router `history.state.back` 逐级后退，深层直达无历史才回父页；`/memo` 2 秒窗口双击退出，首次由 UI store 显示提示条。
- 返回图标：`BackButton.vue` 为唯一子页返回实现，40px圆形玻璃按钮，SVG `M14.5 5.5 8 12l6.5 6.5`、2px stroke、圆头 linecap 与圆角 linejoin，取自 NaviX 样式；MemoDetail、NoteDetail、MemoEditor 与 SettingsView 均引用该组件，不再使用字符 `‹` 或尖角 path。

## 10. 自动验证与外部边界

自动：vue-tsc、Vitest 34 文件182用例、Vite build、Cap sync。测试使用 SQL.js 真迁移库和 fake transport/bridge，验证业务边界。

外部：Java/Gradle 编译，真实 Android AlarmManager/铃声/FGS/权限，SecureStorage/动态图标，IME，真实模型/云语音账号，WebDAV 服务，GitHub Release/Artifact，未知来源授权与 APK 覆盖升级。不得把单测等同于这些验收。
