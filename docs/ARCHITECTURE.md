# 架构基线

> 状态：功能开发完成，2026-12-26 完成 NaviX 风格优化、框架/Android/Actions 整体升级，并按用户最新指示把多智能体路由与自由工具循环重构为单一“备忘录智能体”的受控操作闭环。历史表与旧会话保留兼容，当前运行入口只使用一个智能体。构建与真机验收由 GitHub Actions 和用户完成。

## 1. 技术选型

| 领域 | 基线 | 状态 |
| --- | --- | --- |
| 前端 | Vue 3、TypeScript、Vite，组合式 API | 需求已确认 |
| 路由与状态 | Vue Router、Pinia；敏感配置不得持久化到 Pinia | 需求已确认 |
| 样式 | 自定义 CSS 与主题变量，避免重型 UI 库；浅色/深色共享毛玻璃、阴影、控件和底部安全区变量 | 已确认并落地 |
| 移动容器 | Capacitor 9.2.1；`core` / `android` / `cli` 同一主版本，官方插件同步到 9.x | 已升级并同步 |
| Android 工具链 | Node.js 24 LTS、npm 12.2.3、Temurin JDK 25、Android SDK 37、Build Tools 37.0.0 | 用户最新指示，已落地 |
| 本地数据库 | SQLite，唯一结构化业务存储，版本化迁移 | 需求已确认 |
| 原生扩展 | Android Java + Capacitor 插件，承载提醒、重启恢复、内存 WAV 录音、动态图标与安全存储 | 已落地，待 Runner/真机验证 |
| AI 接口 | OpenAI 兼容 Chat Completions，支持 Tool Calling | 需求已确认 |
| 安全存储 | Android Keystore 保护 API Key 与 WebDAV 密码 | 需求已确认，插件形态待技术选型 |
| 构建 | GitHub Actions；个人使用只产出签名 Release，密钥由生成工作流产出后手动填入 Secrets | 已落地，待 Runner 验证 |

应用稳定版本基线：Vue 3.5.48、Vue Router 5.7.7、Pinia 4.1.1、Vite 8.4.6、`@vitejs/plugin-vue` 6.1.2、TypeScript 6.0.3、`vue-tsc` 3.4.4、Vitest 5.1.2、sql.js 1.17.0；Capacitor core/android/cli 锁定 9.2.1，`@capacitor/app` 9.0.3、`@capacitor-community/sqlite` 9.0.0。精确解析版本记录在 `package-lock.json`。

TypeScript 7.1.2 与当前稳定版 `vue-tsc@3.4.4` 不兼容（后者尝试加载 TypeScript 已不再导出的 `./lib/tsc`），因此当前采用 Vue 工具链可用的最新稳定版本 TypeScript 6.0.3，并移除 TS6 已弃用的 `baseUrl`、改用显式 Node 类型与相对路径映射。后续只有在 Vue 官方类型工具发布兼容版本后才升级 TypeScript 7。

Android 9 原生基线：Gradle Wrapper 9.8.2、Android Gradle Plugin 9.4.1、Google Services 4.5.0，minSdk 26、compile/target SDK 37。SDK Manager 的 API 37 平台包精确名称为 `platforms;android-37.0`，Build Tools 为 `build-tools;37.0.0`。AGP 9 内置 Kotlin 支持；应用无 Cordova 插件，构建不引入 Cordova 兼容模块。生成文件 `capacitor.build.gradle` 的 Java 字节码目标仍由 Capacitor 9 设为 Java 21，云端使用 JDK 25 运行 Gradle 并编译该目标。Release 启用官方模板的 R8 压缩优化与 EdgeToEdge。V4.3 原文中的 Node 20 / JDK 21 / SDK 35 属于立项基线，以用户 2026-12-26 最新升级指示和本节为准。

## 2. 分层与依赖方向

```text
表现层  views / components / stores / router
   │ 只调用应用服务与状态编排，不执行 SQL
   ▼
助手理解层  AssistantProtocol / OpenAiCompatibleClient / TimeParser
   │ 模型只把自然语言转成受约束 JSON 参数
   │ APP 校验结构、时间、缺失字段、候选与操作 UUID
   ▼
AssistantOperationService 操作账本与幂等执行
   │ 真实 Service 写入/删除 → 按 operationId 回读校验 → 真实结果回复
   ▼
业务层  MemoService / QuickNoteService / CategoryService / ReminderService
   │ OperationService / BackupService 等
   │ 唯一业务写入通道；负责事务、校验、日志与确认
   ▼
数据与安全层  Repository / SQLite 迁移 / Secure Storage
   │
   ▼
Capacitor 桥接  Local Notifications / Exact Alarm / BootReceiver
                 AudioRecorder(内存WAV) / Dynamic Icon / Secure Storage
```

关键规则：

1. 表现层和 Agent 层不能把 SQL 当作接口；Repository 只服务业务层。
2. Agent 层提出操作，业务层决定是否允许、是否要确认以及如何落库。
3. 原生提醒是独立可靠性边界。提醒注册失败不回滚已经保存的备忘录，但必须回写失败状态并提示权限或系统能力问题。
4. 外部 AI 与 WebDAV 均为可选能力；不可用时，手动备忘录与本地数据仍可用。
5. `main.css` 是主题令牌与四向安全区基线的维护入口。Android 原生 `MainActivity` 通过 WindowInsets 给内容根设置 statusBars/displayCutout 顶部 padding，`SystemUi` 插件按主题设置黑色/白色系统栏图标；原生激活后 JS 把 `--safe-top` 置 0，防止与 CSS `env()` 双算。Web 端继续使用 `env(safe-area-inset-*)`。底部 `--safe-bottom` 与各页留白仍引用统一变量。
6. AI 对话页使用视口内弹性布局：消息流独立滚动，输入栏处于正常文档流；新增浮层或底部栏时不得重新覆盖最后一条消息或待确认卡片。每条可见消息必须保留 `createdAt` 并显示日期时间；SQLite 历史会话是“新对话”后的持久记录，界面清空不得删除历史。历史面板与模型下拉从左侧直接覆盖弹出，`.assistant-main` 宽度与位置保持不变；两者统一使用完全不透明的页面同色系渐变（浅色蓝/紫/青、深色对应主题），不绘制整页蒙层、不使用半透明或纯白底，会话条目保持细长单行且列表自身可滚动。
7. 触摸列表的卡片主体与四点手柄静态都使用 `touch-action: pan-y` 保留原生滚动。`useLongPressReorder` 在按下时记录原始卡片矩形与起点：卡片主体静止 600ms 进入 `drag-ready`；四点 `data-reorder-handle` 手柄采用 `handleDelay=180ms` 的短按确认窗，不再在 `pointerdown` 时 `preventDefault` 或捕获触点和立即拖动。两者确认前移动超过 8px 都视为纵向滚动，清除计时、释放点击抑制并把本次手势交还原生滚动；确认满对应时长后进入 `drag-ready`、轻震并 `setPointerCapture`，父卡片切为 `touch-action:none`，window 级非被动 `touchmove` 在此时才 `preventDefault` 阻止 Android WebView 改判滚动。进入拖动准备后再移动超过 4px 才开始真正跟手排序。拖动时 `reorderPreviewOffsets` 按原始卡片高度和间距模拟移除/插入后的站位，未拖动的卡片用 `translate3d` 实时让位，松手后父列表先乐观重排再持久化并回读。便签已移除“按住2秒复制”的手势与弹层，卡片右侧复制图标直接调用 `copyTextToClipboard` 复制正文（空正文回退标题）；复制按钮后紧邻独立删除按钮，左滑删除已移除，长按只用于拖动。拖动不得缩小卡片；批量选择态禁用拖动。页面重新挂载/激活后，对话滚动容器必须恢复到底部。
8. 语音识别是输入服务，不是第二个智能体。`AudioRecorderPlugin` 只在内存采集临时 WAV；`SpeechInputService` 将录音发送到用户配置的语音识别模型并拿回文字，识别成功后音频立即释放。应用仍只配置一个“备忘录智能体”，音频不进入聊天模型、SQLite、历史、备份或日志。AI 助手单行输入条前始终有语音图标，但是否允许录音由 `SpeechInputService.availability().available` 门控：未配置/未填 Key/停用时图标只作提示触发器，不点不提示，点击才显示临时不可用原因，永不调用原生录音；直接输入文字与发送不受影响。手动新增备忘录不使用录音，改用纯文本的自然语言快捷填表。
9. 模型按 `ai_models.purpose` 分为 `chat` 与 `speech`，两类各自有独立默认值。AI 助手模型列表与智能体绑定只读取 `chat`；`speech` 只用于转写。AI 助手页的模型切换只更新唯一 `builtin-general` 智能体的 `model_id`。缺少对话模型/Key 或模型请求失败时显示红色警示并保留手动添加备忘录路径，不向厂商发送无效聊天请求；语音文字仍先保存，确认失败原因交给用户。
10. 毛玻璃可点击控件不得叠加 Android WebView 的系统默认方形点击高亮：全局所有元素直接关闭 `-webkit-tap-highlight-color`，非键盘焦点移除 UA outline。`main.css` 为按钮、设置行、分类/统计 pill、卡片和链接按钮统一提供 `scale(.965)` 与轻微亮度变化的按压反馈，拖动中或 `drag-ready` 卡片被排除以免覆盖拖拽 transform；四点手柄自身缩放 `.92`。全局 `useKeyboardVisibility` 监听文字类输入 focus 与 `visualViewport`：移动端聚焦时为 `<html>` 添加 `keyboard-open` 并隐藏底部导航，同时覆盖 `--safe-bottom:0`、`--nav-clearance:10px`、`--fab-bottom:10px`，从根源去掉“只隐藏导航却仍预留底栏高度”的输入法上方大空白；视口恢复/失焦时移除类并复位。AI 助手输入条固定单行，外层与发送按钮全零阴影；不可用提示是输入条上方绝对定位 toast，不改变单行高度。
11. 便签“完成”是持久化的 `archived_at` 完成态，“删除”是保留原归档状态的软删除 `deleted_at`。搜索栏前便签图标打开“便签记录”浮层，普通列表不被替换；顶部按“全部/各分类/未分类”横向筛选并响应搜索，内部以紧凑细长行分为“已完成/已删除”。已完成条目可点开详情、绿色“重启”（清空 `archived_at` 回到普通列表）或软删除；已删除条目可点“恢复”（清空 `deleted_at`），普通便签回普通列表，原已完成便签因保留 `archived_at` 而回已完成。清空已完成只把未删除的已完成便签软删除，之后仍可从已删除恢复。便签分类由 v14 的 `quick_notes.category_id` 保存，新建与详情编辑通过 `GlassOptionPicker` 选择，普通卡片正文行和详情徽章显示归属；分类转移或删除时同步更新便签，删除分类置空且不影响便签本体。AI 历史、便签记录与模型下拉使用完全不透明主题渐变；闹钟“已提醒”使用同背景色系毛玻璃浮层。所有浮层必须支持点击面板外或关闭入口退出。
12. 备忘录主页的 `smartFilter` 是临时视图，默认 `pending` 在标题显示“全部”。`resetSmartFilter(reload)` 统一负责恢复默认：`MemoHomeView` 挂载时先无刷新重置再初始化，`BottomNav` 每次点击“备忘录”（包括已在该页再次点击）都重置并在已初始化时重新拉取列表；其他页通过底部导航或返回进入主页同样得到“全部”，不能沿用上次统计筛选。详情页分类选择复用 `MemoStore.updateMemo` 并更新本地详情快照，返回列表使用显式按钮和标题栏返回箭头两条路径。
13. APP 图标默认值为 `brain`“思维清单”：`DEFAULT_APP_ICON_STYLE`、`iconBridge` 无存储兜底、`DynamicIconPlugin` fallback、Manifest 的启用别名与 Application 图标保持一致。`iconBridge.syncNative()` 启动时把当前显式选择同步给原生；旧用户 localStorage 无选择时迁移为思维清单，已明确选择 default/glow 的不覆盖。三个启动别名仍互斥启用，桌面切换不结束主进程。
14. 分类自定义 Emoji 属于 UI 收藏而非分类记录：`CATEGORY_CUSTOM_ICONS_SETTING_KEY = category.custom_icons.v1` 存于 `app_settings` 并随备份迁移。输入按 grapheme 校验为单个 emoji（支持变体、国旗、肤色、ZWJ），过滤预设重复/非法值并限制 36 个；新增项一律 prepend 到最前，删除仅移出收藏。分类已保存的 icon 字符串不因移除收藏而改写。倒计时卡片按 `memoTimeUrgency` 分级：>2h normal、≤2h two-hour（2s 呼吸）、≤1h one-hour（1s 呼吸）、≤30m imminent（深红常亮）、当分钟 due（常亮）、满 60s overdue。
15. 备忘录清理分两级：已过期/已完成视图的“一键清空”调用 `MemoStore.clearMemosInView(view)`，按当前分类筛选读取该 smart view 全部记录（不跟随搜索词）后逐条软删除到回收站并取消原生提醒；已完成记录保留原 `status='completed'`，恢复后回到已完成。回收站的“批量处理”只在已删除视图启用，卡片切换为选择态并禁用详情跳转、分类下拉、底部操作和长按排序；“全选”只作用于当前可见回收站列表，“删除（N）”经二次确认后调用 `purgeDeletedMemos(ids)`，仅对 `deleted_at IS NOT NULL` 的行执行永久删除，先尽力取消可能残留的原生提醒，再由 SQLite 外键级联清理 `reminder`/分类建议。普通与已完成但未删除的记录不能被永久删除，真实触发历史 `reminder_fires` 和操作日志仍保留。
16. 历史记录清理只删除展示记录，不触碰业务本体：AI 助手历史每条删除调用 `DefaultConversationService.remove`，在同一事务内删除该会话关联的 `assistant_operations` 与 `ai_conversations`，`ai_messages` 由外键级联移除；“清空记录”调用 `clear` 清理全部会话及带会话 ID 的操作账本，未关联会话的独立操作保留，已创建备忘录/便签不变。对话流式生成期间禁用历史删除和清空。闹钟“已提醒”的 `removeTriggeredHistory`/`clearTriggeredHistory` 只写 `reminder_fires`，不删除或取消 `reminder`、不修改 `memo`、不推进或关闭重复计划。便签“已完成”已有卡片删除图标，不重复添加单条删除；底部“清空记录”调用 `removeArchived` 对全部 `archived_at IS NOT NULL AND deleted_at IS NULL` 的便签写 `deleted_at`，普通便签不变。三处均经危险操作二次确认，右下角使用共享的 `HistoryClearButton`，AI 与闹钟单条删除使用共享的 `HistoryDeleteButton`。
17. “备注”已从产品输入、详情展示与模型协议中移除：`AssistantPlan`、JSON 模板、`clear_fields`、`MemoVoiceDraft` 和手动表单不再包含备注通道；模型额外输出的旧字段一律被 `parseAssistantPlan` 忽略，`ChatService`/`AssistantOperationService` 创建新备忘录时不再写备注，详情页也不再渲染 `memo.remarks`。`memo.remarks` 列仅为旧数据库、备份与内部撤回快照保留，不属于可用功能。对明确说出的“提前/提早/早点/早 N 分钟 + 提醒语义”，`applyExplicitAdvanceReminder` 在模型解析后核对用户原话：支持阿拉伯数字、中文数字、半小时/一刻钟/一个半小时/小时/分钟/天等组合，纠正模型漏填或填错的 `remind_before_minutes`，清除同一句误填的延后/相对值，并从误写入的 title/content 剥掉该提醒从句；没有提醒语义的“提前20分钟出发”不触发。该兜底只处理显式提前量，延后与相对当前时间仍以模型语义参数为主。
18. 主页统计条与分类联动：`MemoService.getStats(referenceTime, categoryId?)` 对所有查询追加相同的 `category_id`/未分类 scope；`MemoStore.setFilter` 同时刷新列表和统计，`loadStats` 始终读取 `appStore.categoryFilter`。首张统计卡“全部”对应 `pending/allPending` 并使用黑色选中态；六张统计卡与分类 pill 同为紧凑毛玻璃横向布局，固定等比宽度、低于旧竖向统计卡高度，溢出可横向滚动。手动新增/编辑页改为多张毛玻璃分区卡（标题正文、分类优先级、时间提醒），分类、优先级及重复规则均使用 `GlassOptionPicker`，计划时间使用 `GlassDateTimePicker`，完全不触发 Android 原生 select/datetime 弹窗；时间面板含固定6×7周一首月历、相邻月份点选、今天/明天/后天、小时/分钟步进与 :00/:15/:30/:45 快捷项，并支持清除。`localDateTimePicker.ts` 负责无 UTC 偏移的本地 datetime-local 解析/格式化及月历生成。便签列表点击普通或已完成行都进入独立 `/notes/:id` 详情页。所有新增/编辑弹层（便签新建、分类新增/编辑与图标选择、模型添加/编辑、删除确认、备份选择、选项/时间选择）统一使用 `main.css` 的蓝紫青主题渐变高不透明度毛玻璃（`rgba .985`，深色对应 .985）而非透明或纯白；内部字段沿用玻璃输入、14px 圆角、蓝主按钮/灰次按钮与统一阴影。备忘录详情页的计划时间同样嵌入紧凑型 `GlassDateTimePicker`，选择后调用 `MemoStore.updateMemo` 修改 `scheduled_at/timezone`；若原 `reminder.status=scheduled`，保持原重复规则并按最新提前/延后偏移重新计算触发时间，未来则重排原生闹钟，清除时间或计算后已过去则取消旧闹钟并明确提示；原提醒未开启时不擅自开启。
19. 备份分为配置与数据两个独立 scope，禁止跨 scope 覆盖：配置格式 `format='aimemo-config', format_version=1`，内容仅为 `localStorage['aimemo.preferences.v2']`（主题/主题色/玻璃参数/头像/导航与分类显示）、`aimemo.appIcon.style` 和 `CONFIG_SETTING_KEYS` 白名单 app_settings（可配置本地备份目录、闹钟、自定义分类图标、语音、分类权重、手动排序、远程提示词开关及脱敏后的 WebDAV 元数据）；不包含业务表、API Key 或 WebDAV 密码。恢复配置只替换白名单 app_settings、偏好存储并调用 `iconBridge.setIcon`，不触碰备忘录/便签。数据格式 `format='aimemo-data', format_version=1, db_version=15`，仅包含 `category/memo/reminder/reminder_fires/category_suggestions/ai_conversations/ai_messages/operation_logs/quick_notes/usage_events/assistant_operations`；恢复在单事务内清空并插入这些表，不改 app_settings/偏好/模型。两端均有 SHA-256 checksum；可选 PBKDF2-AES-256-GCM 加密，`importBackup` 自动识别并拦截错误面板 scope。旧 `format_version=1` 全量备份仍可兼容导入，旧 `exportJson` 在导出前也会剥离 WebDAV 明文密码。
20. 统一备份中心与文件桥：设置列表只保留一个“备份与恢复”入口，`BackupCenterPanel` 第一阶段配置 `backup.local_directory`（默认 `AI-Memo`）和 WebDAV，第二阶段用页签切换配置备份/数据备份两组操作。目录保存服务 `get/setLocalBackupDirectory` 接受 Downloads 下 1～6 级普通子目录，拒绝空值、`.`/`..`、盘符及非法字符并限制80字符；`LocalBackupPlugin` 的 MediaStore `RELATIVE_PATH` 与旧版应用 Documents 子目录都使用该配置，导出结果返回实际路径，浏览器回退显示“浏览器默认下载目录/<dir>/”。`createBackupFileName` 使用本地时间 `ai-memo-config|data-YYYYMMDD-HHmmss[-encrypted].json`，远程列表只匹配当前 scope。`WebDavPlugin` 使用 OkHttp 直连绕开 CORS，支持 Basic Auth UTF-8、PROPFIND Depth0/1、404 MKCOL、PUT/GET/DELETE/MOVE；`parseWebDavFileNames` 兼容多命名空间/绝对相对 href/实体/URL 编码。WebDAV 密码读取旧配置时迁入 SecureStorage 并脱敏，恢复必须先列目录、在底部弹层选中具体文件、确认后下载校验恢复。
21. 重置与初始化：入口放在 `BackupCenterPanel` 底部，不新增设置行。`InitializationPanel` 为配置/数据两项分别维护 armed、5 秒倒计时与 busy 状态，确认按钮在倒计时归零前禁用，归零后仍需手动确认；取消、切到另一项、组件卸载会清理计时器。`DefaultInitializationService.initializeConfig` 先枚举模型并删除 Secure Storage 中全部 `model_api_key:*` 与 `webdav.password`，事务内删除 `ai_prompt_versions`、清空提示词自定义字段和智能体模型/参数、删除 `ai_models` 与全部 `app_settings`，随后 `ensureBuiltinAgents` 重建唯一内置智能体；`resetStoredPreferences(true)` 写回默认 UI 偏好并保留 onboarding 状态，分类筛选删除，`iconBridge.setIcon(DEFAULT_APP_ICON_STYLE)` 恢复 brain。`initializeData` 先逐个取消 `reminder` 表中的原生任务，任一失败即抛错且不写数据库；全部成功后按 `DATA_TABLES` 反向顺序在事务内清空 11 张业务表，再尝试清空原生 triggered 队列。初始化实例使用未包装的 SQLite 驱动，不经 `BackupChangeDriver` 标脏，避免重建空库时触发自动备份。配置完成后备份页重载偏好、助手模型目录、WebDAV/本地目录和自动计划；数据完成后助手 `$reset`、备忘录 store `refreshAll` 并恢复全部分类筛选。`tests/initialization.spec.ts` 以真实 SQL.js 迁移库验证两类范围与失败回滚边界。
22. 备忘录页签缓存先显：RouterView 会卸载 `MemoHomeView`，返回时重新挂载并调用 `MemoStore.initialize()`。若 store 已初始化，initialize 调 `refreshAll({silent:true})`，不清空 memos、不设置 loading，仅在后台重新查分类/统计/列表/时间监听；`refreshAll` 用 `showLoading = silent !== true` 控制可见状态，普通手动刷新语义保留。首次/刷新均先 `await loadCategories()` 让分类筛选校准完成，再 `Promise.all(loadStats, loadMemos, loadTimeWatchlist)` 并发查询。`MemoHomeView` 只在 `loading && !initialized` 时显示“加载中…”，返回已有缓存时不再闪“同步中”。`BottomNav` 仅对当前已在 `memo` 路由的重复点击传 `resetSmartFilter(true)`；跨页签只重置状态不查询，由挂载后的静默刷新负责同步，避免双查询。`tests/memoCompletion.spec.ts` 验证外部写入后切回瞬间缓存保持、loading 不切换且后台最终补齐。
23. 分类菜单外部点击隔离：`MemoCard` 的 `.category-dismiss` 不能留在带 `backdrop-filter` 的卡片内，因为该祖先会成为 fixed 子元素的包含块。关闭层改为 `<Teleport to="body">`，全屏 fixed、`z-index:44`，当前 `.memo-card.category-open` 为45保证菜单在上，其余卡片/导航在44下被遮罩。遮罩在 pointerdown 只 stop，不提前删除节点；click 阶段 preventDefault+stopPropagation 后关闭菜单，完整吞掉首次外部点击。当前卡片自身在44遮罩之上，因此根节点 `onRootClickCapture` 在 `categoryMenuOpen` 时检查 click target：属于 `.category-menu` 或 `.category-trigger` 才放行，其它正文/优先级/底部操作按钮都 preventDefault+stopPropagation、关闭菜单并 return，首次不导航也不执行目标按钮；第二次点击菜单已关才放行。该捕获 handler 同时承载批量选择态的选择逻辑。`touch-action:none` 阻止菜单展开时误滚列表。
24. 记录侧栏首击隔离：NotesView `.records-dismiss`、AlarmView `.history-dismiss`、AssistantView `.history-dismiss` 都不能在 pointerdown 就关闭并移除；统一为 pointerdown.stop 保留节点，click.prevent.stop 消费首次完整点击后设置 open=false。遮罩 fixed 全屏、touch-action:none、aria-hidden；抽屉 z-index 高于遮罩一层，面板内操作正常。首次点外部卡片/按钮不会因节点提前消失而穿透，第二击才执行下层行为。
25. 应用发布与自更新：公开仓库 `wangshui898/AI-Memo` 的 Actions 普通 push 只上传 Artifact；Gradle完成后无条件复制为 `build-output/AI-Memo_v<versionName>.apk`，因此Artifact压缩包内部文件名已版本化。手动 `workflow_dispatch.publish_release`（默认 true）再以该版本化文件为源运行 `scripts/releaseMetadata.mjs`，计算大小/SHA-256、生成 `update.json`，由 `gh release create v<versionName> --latest` 发布两个资产。APP 侧 `DefaultUpdateService` 从 `https://github.com/wangshui898/AI-Memo/releases/latest/download/update.json` 读取清单，严格验证版本/文件名/大小/时间和SHA；设置项 `update.accelerator_prefix` 仅接受无凭据/查询的HTTPS前缀并纳入配置备份。`DEFAULT_UPDATE_ACCELERATOR=https://ghproxy.com/`，`getEffectiveAccelerator()` 在未配置时返回ghproxy、配置后返回自定义项，检查与下载先加速后官方，任何失败/无效内容自动回退；保存空值清回默认。APK URL由repo+tag+manifest文件名构造。`AppUpdaterPlugin` 用 OkHttp拉取清单（≤1MB）并流式下载到cache，发进度、校验长度/SHA、可取消；安装前校验缓存路径/包名/更高versionCode，未知来源授权与FileProvider系统安装。设置列表最后一项为“关于 AI-Memo”，展示版本、检查更新、进度/取消/继续安装和“加速器配置”（占位示例ghproxy，保存/恢复默认）；浏览器预览禁用更新。
26. 更新反馈后台持久化：`useUpdateStore` 作为 Pinia 全局状态持有 phase/checkResult/error/progress/downloadedPath，`AboutPanel` 卸载不会中止 `checkForUpdate/downloadUpdate` Promise。`persist()` 将状态写入 `app_settings['update.state.v1']`（不在配置备份白名单）；`hydrate()` 在再次进入或重启时恢复最新/可用/错误结果，若上次停在 checking 或下载中则转成可重试反馈。加速器保存会 resetCheck，配置初始化清空 app_settings 后也回到 idle。说明区只保留“从 GitHub Release 获取正式版本”，其余状态仅在结果区展示。
27. 备忘录展示排序：`memoSort.ts` 只定义 priority/due 与方向循环：due默认asc（剩余时间短→长），priority默认desc（高→低）；第二次相反，第三次默认。置顶项永远优先，缺到期项最后，同值保持原顺序。`MemoHomeView.displayedMemos` 仅重排展示数组，不写数据库；标题工具区最右按钮打开约半宽 `min(39vw,125px)` 半透明毛玻璃菜单，顺序为到期时间、优先级；每行只显示名称和箭头框，未启用箭头留空，活动只显示↑/↓，删去行内说明；底部保留简短“再点换方向，三次恢复默认”。排序启用时四点手柄隐藏、根拖拽返回，默认模式继续乐观重排；统计、批量选择仍按当前完整结果集。`tests/memoSort.spec.ts` 3用例覆盖方向循环、到期空值、置顶与稳定同值。AppUpdaterPlugin 的 expectedSize 使用 `call.getData().optLong` 兼容 JS 小整数桥接，避免下载参数无效。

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
| 提醒真实触发历史 | `reminder_fires` | 只由原生真实触发 ID 回传写入；保存标题/内容快照、原计划时间、记录时间、重复规则，`(reminder_id, scheduled_at)` 唯一防重复；主提醒推进/软删除不影响历史回看 |
| 智能分类 | `category_suggestions` | `expires_at` 持久化；多条建议独立，不阻塞对话 |
| 模型 | `ai_models` | `purpose IN ('chat','speech')` 区分对话与语音转写，两个用途各自维护默认/停用状态；不存 API Key，引用安全存储中的凭据标识 |
| 智能体 | `ai_agents` | 当前仅 `builtin-general`“备忘录智能体”启用且不可停用/删除；旧内置与自定义记录归档保留，不参与路由或执行 |
| 提示词 | `ai_prompts` | `agent_id UNIQUE`；只保留这一条指向智能体的关联字段 |
| 提示词历史 | `ai_prompt_versions` | 保存内容、来源与归档状态；会话引用版本快照 |
| 会话 | `ai_conversations` | 保存智能体、模型、提示词版本及其快照，避免配置变更破坏历史 |
| 消息 | `ai_messages` | 保存会话角色、正文；旧 `tool_calls` 字段仅兼容历史数据 |
| 操作日志 | `operation_logs` | 保存前后快照、批次和撤销状态，是事务回滚的数据基础 |
| 全局设置 | `app_settings` | JSON/字符串值；保存分类权重、倒计时、撤销窗口、远程提示词、`category.custom_icons.v1` 自定义分类 Emoji 收藏，以及 `alarm.settings.v1` 默认闹钟/通知方式/响铃次数/间隔 |

迁移 v3-v9 的扩展表：`quick_notes`（便签，v9 起支持软删除与助手操作 UUID）、`usage_events`（统计事件）、`assistant_operations`（单助手操作账本：UUID、会话、原话、动作、状态、参数/候选、澄清、目标类型/id、结构化结果、时间戳）。

### 4.2 推荐物理约定

以下约定已固化为迁移 v1 的物理基线：

- 主键采用应用生成的 UUID 文本，便于备份、恢复与未来同步；外键列与主键同型。
- 时间戳统一存 UTC 毫秒整数；需要本地时间含义的字段另存 IANA 时区名。仅展示层按设备时区格式化。
- 布尔值用 SQLite 整数 0 / 1；枚举用受约束的大写字符串；JSON 字段在写入和读出时经应用校验。
- `PRAGMA foreign_keys = ON`；外键、唯一约束和检查约束由迁移建立，不能只依赖界面校验。
- `memo` 至少保留 V4.3 的字段并补齐 `created_at`、`updated_at`、`completed_at`；历史 `remarks` 列仅作旧数据/备份兼容保留，当前界面、AI 协议和新写入均不再使用或展示备注。
- 重复规则以 `reminder.repeat_rule` 为准并采用标准 RRULE；未启用提醒时表单中的重复设置不产生独立提醒实体。若产品需要“重复计划但不提醒”，应在 Q-002 改为在 `memo` 同步保存。
- 所有高频查询路径由迁移建立索引，例如计划时间、完成状态、分类过滤、待处理建议、会话与消息排序。

精确列、约束和索引以 `src/database/migrations.ts` 为唯一结构源。迁移 v2 将 `category_suggestions.suggested_category_id` 改为可空并保持 `ON DELETE SET NULL`，确保删除分类会清空历史建议引用而不会级联删除备忘录或提醒。

### 4.3 迁移与事务

- Android 使用 `CapacitorDriver` 操作原生 SQLite；浏览器开发预览使用 `WebSqliteDriver`（SQLite WASM），将数据库字节持久化到 localStorage，两者执行同一套迁移和 Service。
- 第二阶段新增 v2 迁移并在测试中验证：删除分类后，备忘录按“转为未分类”或“转移至其他分类”更新，提醒保留，历史分类建议的目标置空。
- 后续迁移依次增加 v3 便签表、v4 使用统计事件、v5 备忘录置顶、v6 便签归档、v7 备忘录/便签排序字段、v8 备忘录软删除回收站；v9 增加 `assistant_operations` 操作账本与助手操作字段；v10 增加 `reminder_fires` 真实触发历史并回填旧版 `triggered` 记录；v11 给 `ai_models` 增加 `purpose`；v12 给 `memo` 增加 `remind_before_minutes`/`remind_after_minutes`（默认0，0～10080且互斥）；v13 给 `reminder` 增加可空 `ring_count`（仅允许1/3；NULL表示跟随全局默认，显式值表示单卡固定选择）；v14 给 `quick_notes` 增加可空 `category_id`（外键 `REFERENCES category(id) ON DELETE SET NULL` 并建索引，旧便签默认未分类）；v15 给 `ai_messages` 增加可空 `metadata`（仅保存 APP 生成的 AssistantActionCard 及确认/已撤回状态，不进入模型上下文）。迁移版本只向前递增，类别与备份完整性以迁移测试为准。
- 数据库版本只向前递增；每个版本拥有不可变的升级步骤和校验查询。
- 初始化、回滚测试与重复启动测试从空数据库和上一版本快照分别执行。
- 多表写入由 Service 开启事务；Android 提醒注册是外部副作用，不能假设与 SQLite 事务原子提交，因此需要可重试的状态与补偿流程。
- 迁移失败时保留旧数据并阻止业务继续写入，不以删除用户数据库作为恢复手段。

## 5. AI 与提示词边界

用户最新指示取代 V4.3 与旧实现中的多智能体路由、自由 Tool Calling 循环和独立提示词页。当前只存在一个 `builtin-general`“备忘录智能体”；旧智能体/提示词/会话记录归档保留用于备份与历史兼容，不参与运行时决策。旧 `AgentRouter`、`AgentRuntime`、`PromptManager` 和工具执行模块已移除。设置入口与页面标题为“智能体设置”，详情卡片说明其职责与简要工作流程。

```text
用户输入
  → APP 创建 operationId（UUID）并载入待补充操作/候选
  → 单一助手构造“固定 JSON 协议 + 可编辑个性提示词 + 运行时上下文”
  → 模型单次非流式理解，只返回一个受约束 JSON 参数对象
  → APP 严格校验 schema / 禁止时间戳 / 最多一次格式重试（此前无业务写入）
  → CREATE：有时间→TimeParser→备忘录；纯内容无时间→便签；缺时间→持久化追问
  → DELETE：APP 按标题/内容/时间解析候选；唯一→按真实 id 软删除；多条→保存候选并等用户选
  → QUERY：APP 读取真实记录并格式化回复
  → 写入/删除后按 assistantOperationId 或目标 id 回读校验
  → APP 根据已提交事实生成成功/失败回复；模型文本不能宣布业务成功
```

- **模型只做自然语言理解**：不直接访问 SQLite，不再自主多轮调用工具，也不生成最终时间戳或目标 UUID。业务判断与执行全部在 APP。
- **时间输出硬契约**：固定协议要求 `date_expr` 仅输出 `today/tomorrow/yesterday/YYYY-MM-DD/null`，`time_expr` 仅输出 24 小时制 `HH:mm/null`；禁止“今晚/明早/晚上八点”等中文进入结构字段。只给时刻默认 `today`；未说明上下午时按运行时当前本地时间推断今天最近且合理的未来生活时段（08:30“10点”→`today 10:00`；15:00“5点”→`today 17:00`）；“今晚八点”→`today 20:00`，“明早7点”→`tomorrow 07:00`。推断出的今天时刻已过去时仍输出 `today + HH:mm`，由 APP 的 `TimeParser` 返回 `past_time` 并追问，模型不得擅自改为明天或清空字段。固定协议附带五个标准输出示例，避免不同模型或 flash/pro 档位自行换格式。
- **提醒相对时间参数**：模型理解语义后返回互斥整数 `remind_before_minutes`（相对事项开始前，如10:30事项提前20→10:10）、`remind_after_minutes`（相对明确事项结束后，如10:00延后50→10:50）、`remind_in_minutes`（无明确钟点时从当前时间起算，如now+50同时作为计划/提醒）。模型判断时长相对哪个基准；对于明确含提醒语义的“提前/提早/早 N 分钟”从句，`applyExplicitAdvanceReminder` 再按用户原话核对数字，模型漏填、填错或把短语塞进 content 时由 APP 修正结构化字段并清掉泄漏文本，不依赖模型每次都遵从。APP 仍校验0～10080整数、不能before/after同时>0并计算触发。App 由 `reminderTriggerAt` 统一贯通创建/更新/手动编辑/卡片开关/恢复/reconcile；策略存于 memo 两列随备份迁移，撤回快照恢复。
- **中文口语归一化**：同一固定协议内置中文口语习惯而非远程个性段：儿化日期（今儿/明儿/昨晚）、中文钟点与分钟词（半、一刻、三刻、差十分）、相对时长按当前时间换算并跨午夜、模糊时间不编造；标题剥离语气/礼貌/提醒前缀，补充地点金额入 content；改口覆盖 pending 字段；口语取消语义删除与“别提醒我/关提醒”区分。模型只返回归一化后的标准字段，不能把中文时间原样塞入结构字段。
- **参数不足先问再写**：待补充操作保存在 `assistant_operations`，下一句合并已有参数；有日期但无具体时间、明确说“提醒我”却无时间、时间已过去时不得写入。
- **内容与时间分流**：只有内容/“记得买牛奶”没有明确时间时直接进入 `quick_notes`；即使模型误标日程意图，APP 的显式提醒语言校验也会阻止生成无时间备忘录。
- **删除语义与确定性**：删除/查询前把当前未完成事项的真实标题与时间作为只读上下文交给模型做语义匹配，模型返回原题关键词 `terms`，APP 再用真实候选集合校验；支持上午/中午/下午/晚上时段收敛。唯一匹配直接软删除；多候选序号由 APP 校验属于持久化列表，用户选单条或“都取消”时只处理已列出的候选 UUID。取消提醒语句禁止落入事项删除。
- **自然语言修改**：`AssistantPlanAction` 新增 `update`；模型只输出 target（旧事项语义）、新字段值（title/content/category_name/date_expr/time_expr/priority/status/reminder_action）与 clear_fields。APP 复用 `resolveCandidates(...kind=memo, includeCompleted)` 做主要事项模糊匹配：唯一候选直接修改，多条列出候选并持久化 awaiting_input，用户回复序号后合并 updateArgs 再执行。只改日期保留原时刻、只改时刻保留原日期，非法/过去时间继续追问。支持标题、内容、分类（含未分类）、时间、优先级、完成/重启及单个提醒开关；不处理备注、批量修改/重复规则修改。
- **修改快照与模型意图值还原**：每次 update 在 `assistant_operations.payload` 中保存 `before`（Memo 可变字段+status/completedAt）、`reminderBefore`、`updatePatch` 与实际更新字段。`AssistantOperationService.updateMemo` 执行字段更新/完成状态、回读逐字段校验、同步提醒（改时重排、完成/关闭取消、明确开启重排）；失败时尝试按 patch 回滚。成功回复仍保留真实摘要作为文字回退，同时由 APP 根据回读后的实际字段生成黄色 AssistantActionCard；修改卡底部在待处理时显示绿色“确认”与黄色“撤销”，撤销按钮只发送普通用户消息。固定协议要求每次模型输出 `revert_previous:boolean`，由模型理解整句语义判断是否想撤回最近一次修改（“撤回本次修改/撤销刚才的修改/恢复修改前/这次修改不符合预期/刚才那个不对/弄错了/改回来”等均可 true），并明确“不是明天，是后天”属于新修正应 false。`ChatService.handlePlan` 只读取该布尔值（兼容 `revert_update`）调用 `revertLatestUpdate`，不使用用户文本关键词硬匹配；还原只恢复本次 AI 改过的字段及提醒，不覆盖之后手动修改的无关字段，重复返回已还原，不会继续撤销更早操作。
- **幂等与校验**：`operationId` 由 APP 生成并唯一索引写入业务记录；同一操作重试返回已存在目标；相同有效标题+计划时间的备忘录或相同标题+内容的便签不重复插入；创建/删除后回读字段并核对 `deleted_at`。
- **提示词生效来源**：`buildAssistantSystemPrompt` 固定组装 APP 只读操作协议、当前生效的智能体个性提示词、当前时间/时区/分类和待补充上下文。`PromptService.getEffective` 决定个性段来源：远程启用且有缓存时使用最近成功远程版本，否则使用本地自定义/默认；聊天、语音整理、预览与会话快照都读取同一结果。
- **远程提示词**：`DefaultPromptRemoteService` 把配置、缓存、状态写入 `app_settings`，不新增表。冷启动/回前台静默拉取，10 秒超时、15 秒去重、单请求串行；支持 JSON `{version,updatedAt,prompt}` 或纯文本/Markdown，限 20,000 字符。背景失败只记录时间和原因，不向页面发通知，也不清除最近成功版本；远程内容不得覆盖固定 APP 操作协议。
- **发布前修复与远程补丁边界**：开发阶段发现的理解/格式问题直接修改 APP 内置 `PROTOCOL_RULES`、`DEFAULT_ASSISTANT_PROMPT` 与自动化测试并随版本发布；远程 `memo-agent.json` 只作发版后的个性措辞补丁与兜底，不参与承载时间硬规则。因此未配置远程拉取的用户也会获得本次时间推断能力。
- **模型切换与可用性**：AI 助手页从 `assistant` store 读取 `purpose='chat'` 的已启用厂商、Key 状态与每个厂商的预设/在线具体模型目录；下拉项是具体 `model_name`。选择时 `store.selectConcreteModel` 更新 `ai_models.model_name` 并把唯一智能体绑定到厂商，随后 `ChatService.resolveModel` 只在该用途内选择。首次打开下拉自动刷新一次已有 Key 的目录，手动刷新图标强制刷新全部；10 秒超时的目录请求只读 `/models`，不修改当前对话或智能体绑定。`speech` 模型不进入智能体设置、提示词或 AI 助手下拉；`assistantAvailability.ts` 与 `SpeechInputService.availability` 分别生成对话/语音不可用提示。
- **模型品牌图标**：`modelIcons.ts` 静态导入用户提供的 27 个 SVG（来源与文件名见 `src/assets/model-icons/README.md`），`ModelBrandIcon` 负责显示与首字回退。模型记录不新增品牌字段，`providerForModelRecord` 按配置名称、已知模型 ID、Base URL 顺序匹配，因此旧数据无需迁移。模型配置中的额外品牌入口若没有稳定可用的 OpenAI 兼容聊天地址/模型，界面明确要求用户填写自己的兼容地址与模型 ID，不能把图片/视频产品误标为默认可用的聊天模型。
- **时钟**：`TimeParser` 使用传入的 `now`，调用方未提供时才取系统时钟；相对日期在测试和运行时均确定。
- **范围**：新闭环支持新增、删除、只读查询及待补充/闲聊；有时间的新增事项经业务校验后自动注册一次性原生提醒，删除时取消原生任务，注册失败保留备忘录并返回真实警告。重复提醒、批量修改与自然语言更新/完成不交给模型假装执行，重复提醒仍可从手动编辑页设置。

### 5.1 语音输入链路

```text
AI 助手语音（仅当默认启用的 speech 模型及安全存储 Key 均可用）
  → 运行时 RECORD_AUDIO 授权
  → AudioRecorderPlugin：AudioRecord 16kHz/mono/PCM16 → 内存 WAV（不落盘）
  → 用户点按结束或到达原生/JS 最大时长兜底
  → SpeechInputService：读取默认启用的 speech 模型与安全存储 Key
  → multipart POST {baseUrl}/audio/transcriptions（file/model，按厂商能力附加 language/response_format）
  → 返回文字，清理临时字节；识别失败不创建空消息
  → AI 助手页：文字立即显示为用户消息并先写 ai_conversations/ai_messages → ChatService 交给唯一备忘录智能体
     · 对话模型失败：保留用户原话和历史，去掉空助手占位并显示红色原因
  → 未配置/无 Key/停用：单行输入条与前置语音图标照常显示；不点击不提示，点击图标才显示临时红色 toast（约 4.5 秒/输入即收起），不调用 AudioRecorder，可直接打字发送

手动新增备忘录的自然语言快捷填表（纯文字，不录音）
  → 点击标题右侧方形双气泡“识别自然语言”按钮
  → 底部弹出单行横向输入条 + 尾部 AI 星芒识别按钮；全屏透明 dismiss 覆盖其余区域
  → 点击输入条外任意位置/取消：只关闭并清空未提交文字，不穿透点击下层；重开为空
  → MemoVoiceExtractionService 复用单一智能体协议 + TimeParser
  → 回填标题/三行内容/分类/优先级/计划时间/提醒，不自动保存
  → 自动滚动到底部“取消 / 保存”，用户确认后才写业务数据与会话摘要
```

- 只存在一个可配置的“备忘录智能体”。语音识别是独立的 `SpeechInputService`，在“模型配置 → 语音识别模型”中配置凭据与单次最长录音/语言；不新增第二个智能体，不进入智能体绑定或提示词。
- `SpeechInputService` 是唯一接触临时录音的服务。当前提供 OpenAI、硅基流动、智谱 GLM-ASR、Z.ai GLM-ASR、Groq 的官方兼容预置，以及自定义 `/audio/transcriptions` 接口。智谱/Z.ai 官方单段限制 30 秒，`availability.maxDurationSeconds` 会取用户配置与模型上限的较小值，原生录音按该值自动停止。音频只存在原生内存与单次请求调用栈；文字返回后才进入会话/表单。
- AI 助手页输入区只有一行：前置 `.composer-voice`、单行 `.composer-input` 与 `.send-button`。`beginVoice` 在 `speechAvailable === false` 时先 `showSpeechNotice` 后立即返回，不调用 `audioRecorderBridge`；提示由绝对定位的 `.composer-notice` 展示并自动清理，不占输入行高度。`canSend` 只要求非空文字、非 streaming、voicePhase idle；发送按钮在自己可发送时通过 `pointerdown` 阻止默认焦点转移并直接 `send()`，`send()` 主动 blur `composerInputRef` 与当前焦点后再落消息和发起请求，故移动端一次点按即发送并收起输入法；合成 click 因草稿已清空而跳过。回车/键盘发送同样走 `send()` 并 blur；streaming 时由 click 调用 `store.stop()`，pointerdown 不拦截停止。
- 自然语言新增输入是纯文本交互，不调用 `audioRecorderBridge` 或 `SpeechInputService`，因此没有麦克风权限、录音、音频上传或音频留存。`NaturalLanguageMemoPrompt` 的 dismiss 同时 `open=false, text=''`，并在 dock z42 下方放 z41 全屏透明关闭层；该层接收第一次点击并阻止穿透。`MemoVoiceExtractionService` 与聊天共用 `buildAssistantSystemPrompt`、`parseAssistantPlan`、`TimeParser`；对话模型失败或未配置时不丢失输入文字，降级填入标题和正文供用户修改。
- 手动新增/编辑表单移除备注栏与 `SwipeToSave`；新增底部直接提供“取消 / 保存”，内容 textarea 使用 `rows=3` 且禁止拖高。表单不再读取、提交或展示 `remarks`，详情页同样不显示备注；旧数据库里的历史值仅保留在底层列中供兼容，不进入新交互。自然语言整理得到的提前/延后分钟数由表单暂存并随保存写入，闹钟按 `reminderTriggerAt` 使用该偏移。整理成功后通过 `scrollIntoView` 把底部保存按钮滚到可视区。
- 原生录音必须保证 Promise 有确定终点：权限拒绝、设备初始化/读取失败、主动停止、达到最长时长、组件卸载/插件销毁均释放 `AudioRecord` 并清理内存缓冲；JS 在录音和转写阶段显示明确状态，失败不发送空消息。
- 云端语音模型按要求使用用户自己填写的 API Key；密钥只从安全存储读取并放在 `Authorization: Bearer` 请求头，错误消息不回显密钥或原始响应体。语音识别需要网络，服务端数据处理遵循用户所选厂商隐私政策。

### 5.2 远程提示词发布与缓存

```text
GitHub Raw / 自建 HTTPS（可拼接代理前缀或 {url} 模板）
  → 冷启动/回前台后台 GET（10 秒超时、15 秒去重）
  → JSON 或纯文本解析、HTTPS/长度/必填字段校验
  → 成功：app_settings 缓存 version/prompt/updatedAt/fetchedAt + 状态成功/时间
  → 失败：只写 lastAttemptStatus=failed/lastError/lastAttemptAt，保留旧缓存
  → PromptService.getEffective：有效远程缓存 → 本地自定义 → 内置默认
  → buildAssistantSystemPrompt：固定协议最高优先级，远程只填个性提示词段
```

- GitHub 发布文件在 `prompts/memo-agent.json`，说明见 `prompts/README.md`。私有仓库 Raw 需要登录，本功能不存储 GitHub Token，因此远程地址应为公开 Raw、公开静态文件或自建 HTTPS 文件。
- 代理前缀可为直接拼接形式（`https://proxy.example/`）或包含 `{url}` 占位符的模板；配置 URL 与代理均要求 HTTPS（本地开发 localhost 例外）。
- 设置页只把缓存/状态作为记录展示，可手动“立即拉取”；后台启动拉取不弹窗、不跳页、不修改正在编辑的本地兜底提示词。

## 6. 提醒可靠性边界

- `reminder.memo_id UNIQUE` 表达一条备忘录最多一条有效提醒，重复由 RRULE 表达。
- 保存顺序为：先保存备忘录，再检查权限和系统能力，注册原生提醒，最后回写 `notification_id` 与 `scheduled`；注册失败只更新提醒为 `failed`，绝不删除已保存备忘录。
- 原生注册的硬条件是精确闹钟能力；通知权限只影响通知栏和全屏视觉，不再阻止已授权的精确闹钟落库。`NativeReminderPlugin`、`ReminderReceiver` 与 `ReminderRescheduler` 在精确闹钟可用时使用系统 `AlarmManager.setAlarmClock` 与 `AlarmClockInfo`，使系统按闹钟优先级准点唤醒；不可用时原生注册仍明确拒绝，不以“已注册”冒充成功。忽略电池优化属于可选建议。
- 手动新建选择未来计划时间后默认开启一次性提醒，用户可取消；AI 创建的有时间备忘录同样自动注册。删除、完成会取消原生任务，恢复或重新打开未来事项会重新注册。
- 闹钟页打开及从系统设置恢复可见时先执行 `syncTriggered()` 拉取真实回传，再并行读取设置、卡片、历史和权限后立即展示；`reconcile()` 作为单飞后台补偿运行，只补齐没有 reminder 行的旧定时备忘录并重试 `failed`，不会重新注册已有 `scheduled`，完成后仅在 `synced>0` 时刷新卡片。备份恢复，或 `AlarmView.openPermission` 从系统权限设置返回时，显式通过 `reconcile(now, { includeScheduled: true })` 全量重建未来 `scheduled`，不复活用户明确 `cancelled`、过去、已完成或已删除的事项。常规开机与系统日期/时间/时区变化继续由原生 `ReminderRescheduleReceiver` / `ReminderRescheduler` 处理；`NativeReminderPlugin.rescheduleStored` 在 Android 原生冷启动时后台调用同一原生重排，用于强制停止后的系统任务恢复，JS 不等待结果。
- 原生 Java 接收层处理 `BOOT_COMPLETED`、时区和系统时间变化，直接读取 SharedPreferences 并重排；重复规则从原计划时间推进到下一次未来时刻并持久化。
- 接收器使用字符串集合 `triggered` 回传触发 ID，插件兼容旧布尔键；一次性提醒同步为 `triggered`，重复提醒继续为下一周期的 `scheduled`。
- `ReminderNotifications` 为广播与前台服务共用一条高优先级 `CATEGORY_ALARM`/FullScreenIntent 通知；v4 通知渠道保持静音且不震动，只承担视觉与全屏入口。到点后 `ReminderReceiver` 通过 `ContextCompat.startForegroundService` 启动 `ReminderRingService`（manifest `foregroundServiceType=mediaPlayback`，声明 `FOREGROUND_SERVICE` 与 `FOREGROUND_SERVICE_MEDIA_PLAYBACK`），服务用 `MediaPlayer` + `USAGE_ALARM` 直接循环播放系统闹钟铃声并驱动原生 `Vibrator`，约15秒后停止发声但保留通知。`ReminderAlarmActivity` 是独立原生全屏提醒页，不依赖 WebView；关闭时停止铃声服务并取消通知，Android 14+ 需 `USE_FULL_SCREEN_INTENT`。第三方 APP 不能静默写入厂商系统“时钟”列表，APP 不宣称已创建时钟条目。
- 全局闹钟设置在每次 `ReminderService.schedule` 时读取：默认开启开关同时约束手动新建、语音和 AI 创建；通知方式决定 `ReminderRingService` 是否播放铃声/震动，连续三次由 `ReminderReceiver` 用系统闹钟调度顺序执行，间隔由原生 SharedPreferences 保存，最终一次才回传触发 ID。`cancelByMemoId` 必须取消剩余 AlarmManager 并停止当前铃声服务与通知。
- 单卡响铃次数：`reminder.ring_count=NULL` 时沿用全局 `ringMode`；用户从卡片下拉选择一次/三次后写显式1/3并立即以同一触发时间重新注册（到点待确认/已关闭/已提醒记录只持久化偏好，不重新激活），后续普通重新排程、`reconcile`、`reconfigureScheduled`、应用重启和备份恢复都优先保留显式值。`listCards()` 返回未删除、未完成备忘录关联的 `scheduled/failed/triggered/cancelled` 卡片供主页和历史共同派生。
- 主列表状态不设“已过期”：正常开启且系统权限完整时，到点由原生闹钟触发并回传后进入 `triggered=已提醒（红）`；人为关闭是 `cancelled=已关闭（黑）`；未到点是 `scheduled=待提醒（蓝）`；failed=未注册。若 `scheduled且remind_at<=当前时间` 但原生尚未回传，只显示琥珀色“待确认”，它明确表示“已到点、尚未拿到真实响铃证据”，不冒充已提醒，也不宣称已过期（可能处于连续三次的间隔中）。左上角“闹钟记录”分组为：已提醒来自 `reminder_fires`（保留单条删除/清空已提醒）、已关闭来自 cancelled、待确认来自到点未回传的 scheduled、未注册来自 failed。主页每2.5秒静默更新 `alarmNow`、`syncTriggered()` 并重读卡片/历史；待确认在原生回传后自动转已提醒。
- 闹钟卡片喇叭只反映真实 `reminder.status === 'scheduled'`；开启要求未来计划时间，关闭写 `cancelled` 并从有效闹钟主列表隐藏。保存全局设置时 `reconfigureScheduled` 只重注册未删除、未完成且未来有效的当前闹钟。
- 闹钟主列表始终 `JOIN memo`，仅显示 `memo.deleted_at IS NULL` 且 `scheduled` / `failed` 的有效项；删除、完成、取消与已触发项隐藏，恢复并在未来重新 reconcile 后显示。收到原生触发 ID 时先写 `reminder_fires` 再推进/更新 `reminder`，因此重复提醒推进后仍能回看每次真实响铃，未回传的定时或失败记录不会进入历史。

## 7. 安全与隐私

| 边界 | 控制 |
| --- | --- |
| WebView 导航 | Capacitor 导航白名单，禁止任意外部域名跳转 |
| 模型地址 | 仅 HTTPS；本地调试放行内网必须是显式开关且不进入生产默认 |
| 密钥 | API Key、WebDAV 密码经本地 `SecureStorage` 插件用 Android Keystore AES/GCM 加密后保存；UI 只显示掩码，浏览器开发使用显式回退 |
| 普通备份 | 不导出明文密钥；加密备份仅保护备份内容，不能替代安全存储 |
| AI 操作 | 模型只输出固定 JSON 意图参数；APP 严格校验 schema、禁止时间戳、检查待补充/候选归属；业务执行经 Service 和操作账本，模型不能直接访问 SQLite |
| 语音输入 | AI 助手单行输入条始终显示语音图标，但只有配置完整且用户点按时才申请/使用麦克风；未配置时点击只展示临时说明，不调用录音。WAV 只存在原生内存、base64 桥接与单次转写请求，转写完成/失败后清零并释放引用，不写文件、SQLite、备份或日志；永久保存的只有识别文字与用户确认后的业务数据。手动新增自然语言按钮只接收键盘文字，点击外部即清空未提交内容 |
| 日志 | 不记录 Authorization、API Key、密码、完整敏感配置或原始密钥响应 |
| 仓库 | 签名文件与环境密钥不入库；CI 只从 Secrets 注入 |

## 8. 验证策略

- 纯函数和状态机：TimeParser、权重融合、助手 JSON 协议、提示词组装、撤销规则用单元测试覆盖边界与失败分支；相对日期测试必须固定时钟，不得依赖执行测试当天的真实日期。
- 数据层：迁移从空库逐级升级、外键与唯一约束、事务回滚、重启后持久化状态。
- AI：用模拟 OpenAI 兼容非流式响应验证坏 JSON、虚假成功文本、缺参数追问、纯内容分流便签、唯一/多候选删除、UUID 幂等、内容去重和操作后回读；格式重试只发生在业务写入前且最多一次。语音整理测试同时断言请求只有文字消息、复用同一协议并能回填表单，模型异常时保留转写。模型切换测试验证 store 选择更新智能体绑定且下一次请求实际使用所选模型；可用性测试区分无模型、缺 Key、运行时失败和本地保存错误。
- 远程提示词：纯函数验证代理 URL、HTTPS、JSON/Markdown 与损坏内容；集成测试验证禁用不请求、成功写版本/时间、后续失败保留缓存、无缓存失败回到内置默认，以及 ChatService 实际使用远程个性提示词且固定 APP 协议仍在。
- 语音与模型用途：单测验证 v11 迁移/旧模型归为 `chat`、两类默认互不覆盖、对话选择不混入 `speech`、语音 FormData 字段/鉴权/厂商能力/30 秒上限/空转写/HTTP 错误不泄密；缺少语音模型或 Key 的原因明确包含“全局禁用/仅可使用键盘输入”；助手 store 在模型 HTTP 请求发出前已落用户文字，模型失败后 SQLite 与界面仍保留原话且无空气泡。`AudioRecorderPlugin` 的 AudioRecord 编译、权限、内存 WAV、最长时长与真机转写须由 GitHub Runner/用户验收。新增页点外关闭/清空重开、单行输入条与 toast 位置、外层/发送按钮零阴影及触控观感由前端构建/用户真机确认。
- 时间提示契约：`tests/phase3.spec.ts` 断言最终 system prompt 包含标准日期/时刻白名单、禁止中文时间、只给时刻默认 today、上午/下午习惯例子、今晚/明早 JSON 示例、“已过去不得改 tomorrow”、中文口语归一化及模型 JSON 模板不含 `remarks`；`assistant.spec.ts`/`voice.spec.ts` 继续验证模型返回的标准字段经 ChatService/TimeParser 正确写入或追问。通用时间表达式仍以模型语义归一化为主；已发现的显式提前提醒遗漏由 `tests/reminderOffset.spec.ts` 的纯函数测试和 ChatService/语音整理集成用例覆盖，真实模型其他口语仍由用户联调。
- 备忘录视图与详情：store 测试验证从“已完成”等统计调用 `resetSmartFilter` 后恢复 `pending/全部` 并只保留默认待办列表；详情分类走 `updateMemo` 可把分类清空为未分类、再分配分类并同步列表。详情下拉浮层层级/点外关闭、四按钮窄屏排版与底部导航重复点击重置需真机触控复验。
- 自然语言修改/还原与提醒偏移：`tests/assistantUpdate.spec.ts` 12 个用例验证 `revert_previous` 与 update/remind 字段解析；模型旧 `remarks` 与 `clear_fields:remarks` 被忽略；模糊 target 修改标题/分类/优先级/时刻保留原日期并重排提醒；模型返回 `revert_previous=true` 后恢复全部字段与原提醒；重复 true 不误撤更早；多候选序号合并；完成取消提醒并可还原；清空正文/分类并保留历史备注；模型把“提前20分钟提醒我”漏进 remarks/正文、提前量为空或误填延后时，创建和更新均由 APP 原话兜底修复结构化字段、从 title/content 清除泄漏文本并按10:10注册，回复包含实际提前量与时间；提醒 enable/disable 不删除；now+50相对提醒、明确事件后延后50，以及提前改延后后回滚原策略和时间。UI 测试经类型/构建覆盖按钮；真实模型其他语义字段遵循由用户联调。
- 分类收藏与图标默认：纯函数测试验证单个 emoji grapheme（含变体/ZWJ/keycap）、拒绝普通文本/多 emoji、重启解析去重/过滤预设、新增置顶与上限、删除保序；测试同时断言 `DEFAULT_APP_ICON_STYLE/APP_ICON_OPTIONS/appIconUrl` 指向 `brain` 思维清单。收藏 `app_settings` 持久化与原生启动迁移需 Android Runner/真机验证。
- 原生提醒：必须经过 Android 构建和真机场景；仅验证 TypeScript 调用参数不构成“提醒可靠”的证据。
- 提醒历史：单元测试验证删除过滤、恢复重显、真实触发写历史、一次性主列表迁移及重复提醒历史保留；只有真机系统广播/通知实际触发并回传 ID 才能产生生产历史。
- 闹钟配置：服务测试验证默认开启/关闭、卡片喇叭 toggle、连续三次/仅震动/间隔参数传给原生桥；v13 nullable ring_count迁移、全局默认NULL跟随、单卡显式1/3即时重排并在普通reschedule/reconfigure中保持；`listCards`覆盖待提醒、已提醒、已关闭、到点待确认scheduled且排除completed/deleted。界面不将到点未回传误标为已提醒或已过期，仅显示待确认并在真实触发回传后转红。Android端`setAlarmClock`、共享全屏通知、媒体播放前台服务与系统铃声/震动由Runner/真机验收。
- 主页统计/便签与手势：`tests/memoCompletion.spec.ts` 增补分类 scope 用例，验证全部/指定分类/未分类的六项统计分别计算、切换分类同时刷新列表与统计、分类内一键清空只处理当前分类；`tests/reorderPreview.spec.ts` 用不同高度卡片验证拖动让位。便签复制使用 `navigator.clipboard.writeText` 并带 `execCommand('copy')` 回退，卡片右侧复制按钮直接复制并紧邻删除按钮；2秒复制弹层及左滑删除均已移除。键盘隐藏、0.6秒主体拖动、长按后的非被动touchmove捕获、四点手柄180ms短按确认与确认前滚动让位、笔记详情路由、表单毛玻璃外观和统一按压反馈由类型检查、生产构建与用户真机最终确认。
- 备份/WebDAV：`tests/backupScopes.spec.ts` 7用例覆盖配置备份隔离业务与密码、恢复头像/主题/APP图标/设置及自定义备份目录、数据备份隔离配置并恢复备忘录/便签/分类、加密密码错误/缺失、配置/数据跨入口拒绝、旧 WebDAV 明文密码迁移到安全存储、本地目录默认/规范化/越界拒绝、时间文件名解析及多命名空间 PROPFIND XML。真实账号连接、目录创建、列出云端文件、上传后点选恢复需用户用实际 WebDAV 服务验收；Android OkHttp/LocalBackup Java 插件需 GitHub Actions 编译与真机配置目录/下载路径确认。
- 时间状态：纯函数验证 `memoTimeUrgency` 在 >2h、=2h、1h+1ms、=1h、30m+1ms、=30m、到期前1ms 的 two-hour/one-hour/imminent 分级，以及 due 60 秒、overdue 与边界跨越；`memoTimeState` 保持 upcoming/due/overdue 兼容，服务测试验证 upcoming/overdue 列表和统计在宽限分钟结束后迁移。真机 2s/1s 动画节奏与常亮视觉由用户确认。
- 模型目录：测试先模拟 `/models` 返回具体模型，再选择其中一个并断言数据库 `model_name`、智能体绑定、ChatService 返回与请求 `model` 字段一致；目录刷新失败只保留旧/预制选项，不更改聊天绑定。
- 便签分类与记录：`tests/database.spec.ts` 验证 v14 `quick_notes.category_id` 可空及删除分类后自动置空；`tests/historyCleanup.spec.ts` 验证新建/更新分类、删除分类时转移或置空、软删除保留原归档状态、`listDeleted()` 仅返回已删除项、普通便签恢复到普通列表、已完成便签恢复到已完成列表。左上角便签图标浮层仅在前端按 `category_id` 与搜索词派生已完成/已删除分组；分类或状态变更后重新回读 SQLite。各按钮触控、分类条横滑与窄屏观感由真机确认。
- AI 操作结果卡片：模型协议不含卡片字段；APP 在业务写入并回读后构造 `AssistantActionCard`，新增为绿色、修改为黄色、删除为红色，重复添加为中性“已存在”。新增备忘录统一经 `buildMemoCreatedActionCard` 计算实际提醒时间、提醒状态与偏移：AI 对话创建在业务回读后调用；手动新增页 `MemoEditorView.persistAiDraftConversation` 在保存并注册提醒后回读 `Memo` 与 `reminder.findByMemoId`，以真实落库数据生成同一结构，并创建 `自然语言识别：<标题>` 会话。该会话的用户消息保存识别原话，助手消息正文保留纯文本回退，`metadata.assistantCard` 保存完整卡片，重新加载历史时由 `parseAssistantActionCard` 恢复；内存助手 store 同步写入相同消息，进入 AI 助手即可看到。普通问答、追问、失败继续气泡，旧消息或损坏元数据回退纯文本。卡片与 `feedback=confirmed|reverted` 写入 `ai_messages.metadata`，不进入模型上下文；确认只持久化展示状态，撤销沿用 `revertLatestUpdate` 并将原卡标记已撤回。`tests/database.spec.ts` 验证 v15 nullable `metadata`；`tests/assistantCards.spec.ts` 验证新增备忘录/便签、重复添加、修改、自然语言撤回、删除的卡片数据，以及确认/已撤回回写和普通聊天不变。真机视觉与触控由用户确认。
- 自然语言一次点按与便签批量管理：`NaturalLanguageMemoPrompt.vue` 的识别按钮在 `pointerdown` 阶段阻止默认焦点转移并调用 `submit()`，主动 blur 输入框后关闭输入条并发出识别；后续合成 click 或键盘完成因文本已清空不会重复识别。便签记录抽屉与闹钟同宽 `min(76vw,320px)`、顶部 `safe-top + 14px`；分组标题为圆点、名称、紧邻数量，已完成右侧“清空已完成”，已删除右侧“批量操作”。批量态只保留当前筛选可见的已删除便签，全选只作用于该集合；`purgeDeleted(ids)` 以 `deleted_at IS NOT NULL AND id IN (...)` 永久删除，绝不命中普通、已完成但未删除、未选中或不存在的 ID。`tests/historyCleanup.spec.ts` 验证该隔离边界，点按收键盘与批量勾选触控需用户真机验收。
- 闹钟次数锁定展示：`AlarmView` 的 `.alarm-count-select` 在 `item.ringCount === null` 时保持原白底并显示跟随全局的有效次数；用户展开下拉时 `.open` 强制原按钮白底黑字，`.alarm-ring-menu` 与全部选项也使用白底黑字。选择收起后显式 `ringCount=1/3` 的按钮加 `.locked`，显示浅灰底 `#f3f4f6`、黑字 `#111827` 与浅灰边框；再次展开恢复白底，收起继续灰底黑字。`chooseRingCount` 仅在已有显式值等于所选值时跳过，所以“选择值与全局默认相同”也会写为显式并立即锁定；失败后重新读取不改假状态。`tests/reminder.spec.ts` 验证默认三次时主动选择三次写为显式3并重排，真机下拉白底与锁定灰底观感由用户确认。
- 闹钟次数下拉避让底部导航：`AlarmView.toggleRingMenu` 读取次数按钮的视口矩形和 `.bottom-nav` 顶边，以 84px 菜单估算高度与 8px 间距计算上下可用空间；下方不足且上方更大时给 `.alarm-ring-menu` 加 `.drop-up`，改用 `bottom: calc(100% + 6px)` 向上展开，其余场景保持向下。`resize` 与捕获阶段页面滚动会收起菜单，避免滚动后展开方向失效。展开卡片层级为 `z-index:29`，低于 `.bottom-nav` 的 `30`，次数控件无常驻高层级，因此滚动或菜单阴影不会画到工具栏上方；点击遮罩仍关闭菜单，其余白底/锁定态和次数持久化不变。该布局由类型检查、生产构建与真机触控确认，无数据迁移。
- AI 助手输入法可视区：`.assistant-page` 通过 `assistantViewportHeight` 内联高度绑定 `visualViewport.height`，在 `visualViewport.resize`/`window.resize` 时同步，确保 `chat-stream` 与 `.wechat-composer` 始终处于输入法上沿之上。`onComposerFocus` 立即及 90/220/360ms 调度 `restoreLatestPosition`（`nextTick` + RAF + `scrollToLatest('auto')`），每次视口 resize 后下一帧在 `composerFocused || html.keyboard-open` 时再次贴底；`onComposerBlur` 清理延迟任务并恢复高度，卸载移除监听/RAF/定时器。稳定键盘态不监听聊天手动滚动，因此用户仍可上滑历史；新消息/流式回复/会话切换继续用现有自动跟随。各厂商 IME 动画与最终可见范围需真机验收。
- AI 修改卡操作按钮贴底：`AssistantActionCard` 的确认/撤销 footer 依赖 `showFeedbackActions`，而该 prop 在 `store.streaming` 结束后才由 `actionableActionCardId` 开启，因此按钮会比回复正文晚一个状态阶段出现并使滚动内容增高。`AssistantView` 的自动跟随 watch 现包含最后消息的 `streaming`、store 全局 `streaming` 和 `actionableActionCardId`；检测到“非流式且有可操作修改卡”时执行 `restoreLatestPosition()`（`nextTick` + 下一帧 + `scrollToLatest('auto')`），按 footer 已渲染后的最终 `scrollHeight` 贴底，其他流式/会话更新仍用 smooth。`.chat-stream` 底部内边距设为28px、`scroll-padding-bottom`设为30px，保证最末卡片与 Flex 独立占位的 `.wechat-composer` 间有可见间距；确认、撤回、持久化回滚旧卡状态均不改变消息协议。
- App 版本注入：`package.json` 的基础版本为 `1.0.0`；CI 专用 `scripts/appVersion.mjs` 从主/次版本与 `GITHUB_RUN_NUMBER`、`GITHUB_RUN_ATTEMPT` 生成 `versionName=主.次.<run>`（attempt>1 追加 `.attempt`）和 `versionCode=run*1000+attempt`，写入 `GITHUB_ENV` 与步骤摘要，不调用 API、不提交回仓库。Android `app/build.gradle` 仅读取 `APP_VERSION_CODE/APP_VERSION_NAME`，未注入时回退 `1/1.0.0`；Artifact 名包含显示版本与内部版本。`tests/appVersion.spec.ts` 验证递增/重跑/基础版本/非法输入。
- 便签复制与删除：`NotesView` 已完全移除左滑删除（`.note-swipe-shell`、指针跟踪、noteSwipeOffset/shouldOpenNoteSwipe、`src/utils/noteSwipe.ts`及测试），卡片操作区顺序恢复为置顶、完成、复制图标、删除图标；复制调用 `copyTextToClipboard`，删除确认后软删除。`useLongPressReorder` 仅保留0.6秒主体拖动与四点180ms短按确认后拖动，不含copyDelay/onLongPressCopy/2秒复制；四点静止态 `touch-action:pan-y`，确认前8px位移直接滚动，确认后4px起步。
- 新建便签动作区：使用独立 `.note-form-actions/.note-form-button` 复刻备忘录新增页按钮（最小宽度88px、11×18px内边距、15px圆角、13px/650字重、10px间距、主色保存/描边取消与相同阴影），不再复用会命中全局窄版覆盖的 `.modal-actions/.modal-button`。
- 备份失败归因：`BackupScopeRuntime.lastFailures` 保存 target/reason，`lastOutcome` 区分 success/partial/failed，`lastMode/lastInterval` 保存本次执行模式与间隔；自动执行开始时快照计划。自动结果卡按模式输出标题，分别显示成功文件与每个失败目标；全失败为红色、部分完成为琥珀并保留成功行。手动本地/WebDAV导出与恢复反馈同样带“手动备份/手动恢复 + 目标 + 原因 + 排查方向”。旧状态缺结构化字段时回退 lastError。
- 备份操作卡与提示生命周期：`BackupPanel` 本地/WebDAV操作卡分别由 `targets.local` 与 `targets.webdav && webdavReady` 条件渲染；模式行命名为手动/定时/自动，自动模式紧邻显示按 scope 区分的触发说明。手动导出/上传成功通过单一 feedbackTimer 3秒后清空，新提示/卸载清除旧计时器；非成功手动提示带关闭按钮。自动失败/部分完成结果带关闭按钮，调用 `dismissResult(scope)` 清空结果、错误与dirty并持久化，保留 lastAttemptAt 不改变定时节奏。
- 备份配置折叠头：`BackupCenterPanel` 的 `<details>` 摘要标题为“备份配置”，chevron 位于最左侧，默认右向，展开时旋转90°向下；折叠体仍包含本地目录和 WebDAV 配置。
- 提醒时间与展示：`MemoEditorView.reminderPreview` 用 `reminderTriggerAt` 分别展示计划时间/提醒时间/提前延后量，自然识别结果明确播报两者；明确偏移即使全局默认关闭也会开启该条提醒。`AssistantActionCardItem` 带 remindBeforeMinutes/remindAfterMinutes，APP 由回读记录构造；新增备忘录卡不显示添加时间，只展示计划时间、提醒时间与偏移胶囊，修改/删除卡保留操作时间。独立统计页仅留汇总卡与模型请求统计；便签详情四按钮取消窄屏两列断点保持一排；闹钟锁定按钮使用更浅灰底 `#f3f4f6`。
- 备忘录双时间展示：`MemoCard` 列表默认不渲染正文摘要或创建时间，正文只在 `MemoDetailView` 查看。标题之后先显示红色“提前/延后 N 分钟提醒”（仅scheduled偏移>0），再渲染压缩后的淡蓝色时间卡，上行计划时间、下行提醒时间；提醒时刻取列表联查的 `reminderAt`，缺值才按偏移计算，`reminderStatus` 为空/关闭显示“未开启”。整张时间卡使用浅蓝背景、淡蓝描边与柔蓝左内边线；提醒为scheduled且时刻不同于计划时，只将提醒行标签和值改为柔和蓝并加粗，不使用红色。卡片底部 `.memo-footer` 是正常文档流 Flex 行，左侧 `.memo-footer-meta`、右侧 `.memo-actions`（完成、喇叭、删除均27px高），底栏 `margin-top:10px`，回收站/批量态只显示22px被动信息行；底栏不依赖绝对定位和固定 padding，不受 `main.css` 的 `!important` 内边距或卡片高度模式影响。普通卡片左栏无论是否已有分类都渲染 `.category-trigger`：按钮显示当前图标/名称或未分类，菜单首项未分类并对当前项打勾，选择 null 或分类 ID 后由 `MemoHomeView.setCategory(id, string|null)` 调 `MemoStore.updateMemo` 更新并刷新；批量选择态仍为静态标签。分类名与菜单项均在可用宽度内省略，分类多时纵向滚动。`MemoDetailView` 仍展示完整正文，并回读 `reminder` 把计划、提醒两行放到详情列表最前，提醒时间在与计划不同且开启时使用相同淡蓝强调，附关闭/未注册/已提醒状态；创建时间在最后。计划时间仍用 `GlassDateTimePicker` 修改，原有重排/取消提醒逻辑不变。
- 备份中心折叠与自动备份：`BackupCenterPanel` 用默认关闭的原生 `<details>` 收纳本地目录/WebDAV 配置，摘要显示当前目录及 WebDAV 未配置/检测中/已连接/未连通；进入页面、保存或恢复配置后用真实 `testConnection` 检查，只有 connected 才开放 WebDAV 目标。类型页签直接位于折叠设置下方，`BackupPanel` 用39px扁平行内SVG按钮呈现手动/定时/自动三模式。`BackupPlan.targets={local,webdav}` per scope独立持久化，默认 local=true/webdav=false；未配置/检测中/未连通时 WebDAV 复选框灰显不可选，点击仅显示原因。自动执行只分发到勾选目标；全部未选时 `isBackupDue=false`，一成一败记录部分错误，全失败保持改动dirty。`DefaultBackupAutomationService` 使用未加密分域JSON，30s轮询、2.5s改动去抖、回前台/可见补做；`BackupChangeDriver` 跟踪真实SQLite changes与配置设置，偏好/图标事件补足localStorage。进程未运行时下次启动补做，不宣称原生后台常驻。
- 构建发布：CI 在 GitHub Runner 上只验证签名 Release；本地无法执行的环节在状态文档明确标为外部验证待办。
