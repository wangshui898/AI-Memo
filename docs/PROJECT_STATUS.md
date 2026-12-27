# 项目状态

> 更新日期：2026-12-26
> 当前里程碑：功能、视觉优化、框架/工具链升级、单助手闭环、AI 操作结果卡片与确认/撤销、系统闹钟调度与原生铃声、便签分类与已完成/已删除记录恢复、便签独立详情与手势、分类联动统计、输入法贴底与弹层视觉统一、统一备份中心与原生 WebDAV 等已完成，等待本次提交推送后的 GitHub Actions 结果与用户真机/真实账号验收
> 阶段进度：代码开发完成；云端构建、真机能力和真实账号联调由用户验收

## 当前结论

应用功能开发已完成：备忘录、便签、AI 引擎与对话、智能分类与撤销、原生提醒、云端语音输入、加密备份、WebDAV、统计、权限检查、外观导航和提示词管理都已实现。2026-12-26 完成参考 NaviX 的玻璃视觉与细节优化、应用框架/Android 工程/GitHub Actions 整体升级，并将 AI 重构为单一“备忘录智能体”：模型理解文本并返回结构化参数，APP负责追问、校验、执行、回读。最新备份体系拆为配置备份与数据备份：配置覆盖主题、毛玻璃、头像、导航、APP图标及快捷 app_settings；数据覆盖备忘录、便签、分类、提醒与历史。本地导出由原生 MediaStore 写入公共“下载/AI-Memo”并显示实际路径/文件名；WebDAV参照NaviX改为OkHttp原生桥接，支持目录创建、密码迁移安全存储、上传后显示文件名，并在恢复前拉取云端备份列表、手动选择文件后校验恢复。便签分类归属与左上角已完成/已删除记录（分类筛选、重启、恢复）、新增页毛玻璃、便签详情、0.6秒主体拖动/四点即时拖动、卡片复制按钮与左滑删除、统一按压、分类联动统计和系统闹钟/铃声前台服务保持。APK由GitHub Actions产出并由用户手动验收。

## 已完成范围

| 领域 | 结果 |
| --- | --- |
| 应用框架 | Vue 3.5.48、Vue Router 5.7.7、Pinia 4.1.1、Vite 8.4.6、TypeScript 6.0.3、Vitest 5.1.2、Capacitor 9.2.1；SQLite 版本化迁移 v1-v15；原生与浏览器驱动 |
| 云端构建 | Node.js 24 LTS、npm 12.2.3、Temurin JDK 25、Gradle 9.8.2、AGP 9.4.1、Android SDK 37 / Build Tools 37.0.0；Actions 均升级到 Node 24 兼容稳定版 |
| 备忘录与分类 | 统计筛选、即将提醒、已过期、回收站、搜索、CRUD、置顶、排序与分类管理；分类 Emoji 弹窗关闭旁新增“＋”，展开输入条收藏单个 emoji（支持变体/国旗/肤色/ZWJ），存 `app_settings.category.custom_icons.v1`，新增项置顶、每项右上角删除角标，去重/最多36个，删除只移出收藏；系统预设72个仍保留。详情分类下拉/返回列表、主页默认全部、卡片闹钟和长按排序保持 |
| 备忘录批量清理 | “已过期/已完成”标题右侧“一键清空”经带数量确认后，把当前分类视图全部软删除到回收站并取消原生提醒，不跟随搜索词，已完成项恢复后仍回已完成；“已删除”提供“批量处理→全选/逐条勾选→删除（N）→确认”，批量态卡片只响应选择并隐藏其它操作、禁用拖拽，永久删除仅允许 `deleted_at IS NOT NULL` 记录并级联清理提醒 | `MemoHomeView.vue`、`MemoCard.vue`、`memo.ts`、`memoService.ts`、`contracts.ts`、`tests/memoCompletion.spec.ts` | 类型检查、132 个自动化用例与 Web 构建通过；分类scope与真机触控由用户复验，永久删除保留 `reminder_fires` 历史 |
| 历史记录清理 | AI 历史每条会话后新增删除图标，右下角“清空记录”；单条事务删除会话关联操作账本+会话、消息级联，清空清全部会话及关联账本，独立操作和业务数据保留，流式回复时禁用。闹钟“已提醒”每条后新增删除图标、右下角“清空记录”，只删 `reminder_fires`，不影响备忘录或后续提醒。便签左上角改为便签图标并打开“便签记录”浮层，分为“已完成/已删除”细长行并可切换分类筛选；已完成可重启或删除，已删除恢复后按原归档状态回到普通或已完成，清空已完成只移入已删除仍可恢复 | `AssistantView.vue`、`AlarmView.vue`、`NotesView.vue`、`HistoryDeleteButton.vue`、`HistoryClearButton.vue`、`conversationService.ts`、`reminderService.ts`、`quickNoteService.ts`、`tests/historyCleanup.spec.ts` | 类型检查、132 个用例与 Web 构建通过；既有隔离验证保持 |
| 便签与详情 | 列表与记录浮层中的已完成条目点击进入 `/notes/:id`详情。便签/备忘录主体按住0.6秒后移动拖动；长按态通过pointer capture+非被动touchmove阻止WebView滚动接管，四点手柄立即拖。便签已移除2秒复制手势，卡片右侧复制图标直接复制正文并toast；卡片左滑露出红色删除按钮并可吸附开关；左上角便签图标浮层按分类筛选已完成/已删除，已完成条目可重启回普通列表，已删除条目恢复后按原归档状态回普通或已完成，清空已完成可再恢复 | `NotesView.vue`、`NoteDetailView.vue`、`useLongPressReorder.ts`、`clipboard.ts`、`router/index.ts` | 类型检查、132用例、Web构建通过；便签归类/重启/恢复由服务测试验证；真实触屏0.6秒主体拖动、记录浮层分类筛选/重启/恢复、滚动阈值、复制按钮、左滑删除与系统剪贴板由用户复验 |
| 备忘录智能体 | 单一入口/无路由/单次非流式/JSON协议校验，支持新增、语义删除、查询、修改、时间与口语归一化。协议与解析移除备注字段；三类提醒偏移 `remind_before_minutes`、`remind_after_minutes`、`remind_in_minutes` 均输出整数分钟。对明确带提醒语义的“提前/提早/早 N 分钟”从句，APP 用原话中文时长兜底纠正模型漏填/误填并清理泄漏至 title/content 的短语；无提醒语义的“提前出发”不误判。修改、完成重启、提醒开关、多候选、逐字段回读、失败回滚和 `revert_previous` 意图还原保持，快照同时保存/恢复提醒策略与原触发时间。仍不支持批量修改/重复规则/清空全部 |
| 备注收口与提前提醒兜底 | `AssistantPlan`/固定 JSON/`clear_fields`/`MemoVoiceDraft`/手动表单/详情页均无备注读写；模型旧 `remarks` 输入被忽略，新 AI 备忘录不写备注；底层 `memo.remarks` 仅兼容旧库与撤回快照。新增 `applyExplicitAdvanceReminder`，支持中文/阿拉伯数字、半/一刻/一个半、小时/分钟/天等组合；纠正 before 并清掉冲突 after/in，ChatService 创建/更新及手动自然语言共用。手动自然语言草稿携带偏移保存并按触发时间注册 | `assistantProtocol.ts`、`reminderOffset.ts`、`chatService.ts`、`assistantOperationService.ts`、`memoVoiceService.ts`、`MemoEditorView.vue`、`MemoDetailView.vue`、`tests/reminderOffset.spec.ts`、`tests/assistantUpdate.spec.ts`、`tests/voice.spec.ts` | 类型检查、132用例、Web构建通过；截图场景、同类更新/语音回归保持 |
| AI 配置 | 设置入口与页内标题统一为“模型配置”，分为“对话模型（必配）”与“语音识别模型（语音输入必配）”两个页签；`ai_models.purpose` 区分用途且默认互不覆盖。对话模型保留品牌 SVG/在线目录/测试/启停/默认；语音模型预置 OpenAI、硅基流动、智谱 GLM-ASR、Z.ai GLM-ASR、Groq 与自定义 Whisper 兼容接口，提供单次最长 30/60/120 秒与中文/英文/自动识别。AI 助手只列启用对话模型，选择后更新具体 `model_name` 并绑定唯一智能体；“智能体设置”不显示语音模型 |
| 远程提示词 | “智能体设置”提供远程拉取开关、GitHub Raw/HTTPS 地址、可选代理前缀、立即拉取；冷启动/回前台静默更新并记录成功版本、文件时间、拉取时间及失败原因。固定协议优先，兜底依次为最近成功远程版本、本地自定义、内置默认；仓库提供可直接编辑的 `prompts/memo-agent.json` |
| AI 助手操作结果卡片 | 成功的新增/修改/删除回复显示固定卡片：新增绿色、修改黄色、删除红色、重复添加中性“已存在”；展示实际标题、可选正文、操作/计划/提醒时间与修改项；黄色修改卡提供绿色“确认”与黄色“撤销”，确认仅持久化展示状态，撤销沿用安全回滚并将原卡更新为“已撤回”。普通问答与旧消息保持气泡 | `AssistantActionCard.vue`、`AssistantView.vue`、`assistant.ts`、`chatService.ts`、`assistantOperationService.ts`、`conversationService.ts`、`assistantCards.ts`、`migrations.ts`、`tests/assistantCards.spec.ts` | 类型检查、23文件132用例与构建通过；卡片生成/回退/确认/撤回状态持久化自动验证；浅色/深色与真机按压观感由用户确认 |
| 智能分类与撤销 | 三路评分、持久化倒计时确认、操作日志与窗口内回滚 |
| 原生闹钟 | `setAlarmClock(AlarmClockInfo)` 系统闹钟调度；`ReminderNotifications` 共享全屏通知；`ReminderRingService` mediaPlayback 前台服务直接用 `USAGE_ALARM` 播放系统默认闹钟铃声并震动15秒，连续三次间隔重现；通知权限不再阻止落库，精确闹钟仍为硬条件；全屏 Activity 关闭/取消同步停铃声。其它原生插件保持 | `NativeReminderPlugin.java`、`ReminderReceiver.java`、`ReminderRescheduler.java`、`ReminderRingService.java`、`ReminderNotifications.java`、`ReminderChannels.java`、`ReminderAlarmActivity.java`、`AndroidManifest.xml` | Java 改动已静态审查，仅由 GitHub Actions 编译与用户真机验证；当前环境未跑本地 Gradle，响铃/锁屏/权限/FGS 仍需真机确认 |
| 统一备份中心 | 设置只保留一个“备份与恢复”：第一步配置本地备份目录（默认`AI-Memo`，可改Downloads下多级子目录、规范化/越界校验/恢复默认）和WebDAV；第二步以页签切换配置备份/数据备份。旧section链接映射兼容，APP图标仍倒数第三 | `BackupCenterPanel.vue`、`WebdavConfigPanel.vue`、`SettingsView.vue`、`BackupService`目录配置、`backupScopes.spec.ts` | 类型检查和132用例通过；目录默认/规范化/拒绝越界与配置备份还原已自动验证；真机布局/目录输入由用户确认 |
| 配置备份与恢复 | 独立 `aimemo-config` 格式，含偏好存储（主题/毛玻璃/头像/导航/分类显示）、APP图标和白名单设置（含自定义本地备份目录）；不包含业务数据、API Key、WebDAV密码。支持本地/WebDAV上传及列表选择恢复 | `backupService.ts`、`BackupPanel.vue`、`preferences.ts`、`iconBridge.ts`、`LocalBackupPlugin.java`、`tests/backupScopes.spec.ts` | 类型检查/132用例/构建通过；配置恢复还原自定义目录/主题/头像/图标；真机反馈由用户确认 |
| 数据备份与恢复 | 独立 `aimemo-data` 格式，含分类、备忘录、提醒/真实闹钟历史、便签、AI对话与操作账本；不覆盖外观/模型/WebDAV/本地目录配置。单事务替换并取消旧原生闹钟、重排恢复提醒；保留旧版全量导入 | `backupService.ts`、`BackupPanel.vue`、`ReminderService`、`tests/backupScopes.spec.ts` | 类型检查/132用例/构建通过；旧格式兼容与加密回归通过；真机提醒重排由用户验收 |
| WebDAV 与本地文件桥 | `WebDavPlugin` OkHttp原生PROPFIND/MKCOL/PUT/GET/DELETE/MOVE，兼容多命名空间列表XML与UTF8 Basic Auth；密码迁SecureStorage。`LocalBackupPlugin` MediaStore写`Download/<配置目录>/`；远程备份显示实际文件名，恢复先列同scope文件再选择确认 | `WebDavPlugin.java`、`LocalBackupPlugin.java`、`webdavService.ts`、`localBackupBridge.ts`、`WebdavConfigPanel.vue`、`MainActivity.java`、`android/app/build.gradle` | JS单测/构建通过；新增OkHttp依赖与Java插件需GitHub Actions编译，真实WebDAV账号/目录/列表/下载及真机自定义路径由用户验收 |
| 自绘时间与选项面板 | 备忘录详情计划时间可直接修改/清除并同步重排或关闭已开启提醒；`GlassDateTimePicker`含6×7月历、相邻月、今天/明天/后天、时分步进和分钟快捷档；`GlassOptionPicker`替换新增/编辑页分类与优先级原生select；`localDateTimePicker.ts`本地时间纯函数 | `GlassDateTimePicker.vue`、`GlassOptionPicker.vue`、`MemoDetailView.vue`、`MemoEditorView.vue`、`localDateTimePicker.ts`、`tests/localDateTimePicker.spec.ts` | 类型检查、23文件132用例与构建通过；时间往返/月历/步进自动验证；真机弹层外观、触摸滚动及提醒重排/取消由用户验收 |
| 闹钟卡片次数与状态 | 卡片“一次/三次”带前置箭头下拉，单卡改次数并即时重排未来原生闹钟。不设“已过期”正式状态：正常到点回传→已提醒红；人为关闭→已关闭黑；未来→待提醒蓝；到点但尚未回传→待确认琥珀（不冒充已提醒，连续三次间隔中也如此）；failed→未注册。左上角“闹钟记录”按已提醒/已关闭/待确认/未注册分组，真实响铃保留删除/清空，2.5秒轮询待确认自动转已提醒 | `AlarmView.vue`、`reminderService.ts`、`models.ts`、`migrations.ts`、`tests/reminder.spec.ts`、`tests/database.spec.ts` | 类型检查、23文件132用例与构建通过；v13迁移、全局跟随/单卡固定、重排保留、状态数据自动验证；真机下拉/状态颜色/待确认转已提醒由用户确认 |
| AI 助手单行输入与云端语音门控 | 输入条固定一行：`.composer-voice` 语音图标 → 单行 `<input type=text>` → “发送/停止”，无模式切换、无整块录音条、无多行高度。可直接键盘打字并发送；发送按钮在 pointerdown 阶段直接提交并主动 blur 输入框，一次点按即发送并收起输入法，回车同样 blur，streaming 时 click 仍为停止；`SpeechInputService` 未配置/无 Key/停用时 `beginVoice` 仅显示约 4.5 秒的浮层 toast（开始输入提前收起），不点击不提示、不调用 `AudioRecorderPlugin`。配置完整时点击语音图标录音/识别，文字仍先写 SQLite 再交智能体。`wechat-composer`、`composer-voice`、`composer-input`、`send-button` 的 `box-shadow` 全部为 none，输入原生外观/焦点 outline 均清除，仅外层圆角边框聚焦换色 |
| 备忘录新增与编辑 | 移除 `SwipeToSave` 与新增页语音气泡，保留原页面标题/返回与表单结构；底部固定“取消 / 保存”，保存可直接点击。内容框 `rows=3` 且不可拖高，表单与详情均不再读取/提交/显示备注，旧库历史值仅留底层。收紧间距让主要信息尽量一屏显示。自然语言回填同时保存提前/延后偏移。标题右侧方形双气泡按钮标注“识别自然语言”，点击弹出底部单行输入条与 AI 星芒识别按钮，只收键盘文字不录音；z41 透明关闭层覆盖其余页面并吃掉第一次点击，点击外部/取消/再次点识别只关闭并清空未提交文字，重新打开为空。识别提交后才回填并滚动到保存，保存后写摘要历史 |
| APP 图标 | 三张图已生成各密度资源；默认改为 `brain`“思维清单”，Manifest 的 brain 启动别名/Application 图标启用，JS 默认/回退、原生 setIcon fallback 与旧别名迁移一致。`iconBridge.syncNative` 启动同步原生：无历史选择的旧用户迁移思维清单，明确选择过蓝色/霓虹的保留。选择页顺序仍为思维清单、蓝色备忘、霓虹日程，当前项勾选/设置缩略图同步显示脑图标 |
| 体验与统计 | 新增/编辑页为毛玻璃分区卡；全局按钮/设置/卡片 `.965` 按压缩放与亮度反馈；文字输入时底栏滑出且 `html.keyboard-open` 同步取消底栏预留间距，输入框贴近键盘；便签新增与分类/模型/确认/备份弹层统一98.5%不透明蓝紫青渐变毛玻璃、玻璃字段和蓝灰按钮；统计6张横向可滑紧凑卡、分类scope联动；保留NaviX、倒计时、AI零阴影等 |

## 验证状态

- 使用现有 Node 24.24.0 与临时 npm 12.2.3 验证：`vue-tsc` 类型检查通过，Vitest 5 的 23 个测试文件共 132 个用例通过，Vite 8.4.6 生产构建通过，Capacitor 9.2.1 `cap sync android` 成功。
- 备份专项验证：`tests/backupScopes.spec.ts` 7用例覆盖配置/数据隔离、头像/图标/主题/自定义目录恢复、目录默认与规范化及非法路径拒绝、加密错误密码/缺失密码、错误备份入口、WebDAV密码迁移、时间文件名及不同命名空间PROPFIND解析；旧全量备份与PBKDF2/AES-GCM回归通过。真实WebDAV账号与Android原生文件写入必须由用户验收。
- 自绘选择器验证：`tests/localDateTimePicker.spec.ts` 4用例验证本地datetime-local往返无UTC偏差、空值fallback、中文摘要、周一首6周月历/相邻月/今天标记及环绕步进；类型检查/132用例/生产构建通过。备忘录详情时间修改与现有原生提醒联动需用户真机验收。
- 闹钟次数/状态验证：迁移v13 nullable `ring_count`；新增测试验证全局three下新卡NULL跟随、单卡设一次后显式普通reschedule/reconfigure仍保持；`listCards`包含待提醒、triggered已提醒、cancelled已关闭、到点待确认scheduled并排除completed/deleted，已关闭卡修改次数只更新偏好不重新激活。界面将到点未回传显示待确认，不误标已过期；原生回传后自动转已提醒。类型检查/132用例通过，真机交互由用户验收。
- 本轮新增验证：分类统计 scope/分类内清空集成用例与3个不同高度卡片动态让位纯函数用例通过；主体长按指针捕获+非被动touchmove、拖动/滚动阈值、四点即时拖动、卡片复制及左滑删除由用户真机确认；2秒复制手势已移除。Android新增Java服务需GitHub Actions编译/真机。
- 输入法空白/弹层统一验证：类型检查、23文件132用例、生产构建与Capacitor同步通过；键盘态取消 `--nav-clearance` 预留与高不透明渐变弹层属于CSS/模板改动，无新增业务逻辑。不同厂商输入法、暗色主题与各新增弹层观感由用户真机确认。
- 提前提醒/备注验证覆盖：`reminderOffset.spec.ts` 3 个用例验证阿拉伯/中文数字与时长组合、提醒语义门槛、纠正空/错字段并清除 title/content 泄漏；ChatService 模拟截图模型漏填并把提前句放入 `remarks`，创建回复含提前20分钟/10:10且库内 before=20、正文/备注空、提醒注册10:10；更新可纠正误填延后；语音整理在模型漏填时回填20且 system prompt 不含 remarks；协议清空指令不再处理备注。真实模型后续遵循与详情/响铃真机展示由用户复验。
- 批量清理集成测试覆盖：过期视图在搜索只命中一条时仍清空全部过期事项、软删除进入回收站、对应提醒改为 cancelled、统计同步且恢复已完成项保持完成态；回收站永久删除只清理目标记录并级联移除 reminder，普通备忘录的数据与已开启闹钟不受影响，未知 ID 被跳过。按钮布局、批量勾选与确认交互由用户真机复验。
- 历史记录清理集成测试覆盖：AI 单条删除会话后消息与关联操作账本消失、独立操作保留，清空只移除剩余会话及关联账本，已创建备忘录仍正常；闹钟历史单条/全部删除不改变 `scheduled` 提醒或 active 备忘录，重复删返回 false/0；清空已完成仅软删除归档便签，普通便签保留；便签分类/重启/恢复用例验证分类数据、分类转移或删除置空、已删除恢复保留原归档状态且不能重复恢复。页面按钮位置、分类条横滑、触控和空状态由用户真机复验。
- 新增远程提示词测试覆盖代理拼接、JSON/Markdown、版本/时间记录、失败静默兜底、损坏文件不覆盖缓存，以及聊天实际使用远程个性提示词且固定 APP 协议仍保留；未连接真实 GitHub 公开地址或国内代理做真机网络联调。
- 新增快捷完成 store 集成测试覆盖待办列表移除、原生提醒取消路径、completed 统计增加、已完成视图归类和重新打开后的双向迁移；真实触屏命中区域与勾选样式由用户真机确认。
- 新增闹钟配置测试覆盖默认关闭、卡片喇叭与主列表显隐、连续三次/仅震动/3分钟间隔参数；本轮 Java 改用 setAlarmClock 与 ReminderRingService 直接系统铃声/震动，仍需 Runner 编译与真机验证。
- 新增模型配置测试覆盖 27 个图标 ID、品牌映射、不可用提示；刷新具体模型目录后选择 `model-pro`，数据库模型名、智能体绑定、ChatService 返回值与 HTTP 请求 `model` 字段一致。
- 新增模型用途/云端语音测试覆盖：v11 迁移令旧模型默认 `chat`；对话/语音各自默认互不覆盖（首条显式 false 仍自动默认）；AI 助手只把 `chat` 放进模型下拉；未配语音模型/缺 Key 的可操作原因；OpenAI multipart 的 `file/model/language/response_format`、Bearer、WAV 字节与 `/audio/transcriptions` 地址；智谱预置的 30 秒实际上限与不支持的字段省略；HTTP 401/空转写/空录音错误且不泄露 Key；音频请求不写入会话。
- 新增助手持久化测试覆盖：模型 HTTP 请求发出前 SQLite 已有用户文字；成功后界面/SQLite 各为一条用户消息与一条助手回复；模型网络失败后界面与 SQLite 仍保留用户原话且无空助手占位、不误写业务数据。原有语音整理测试保留，覆盖文字进入单一智能体协议及表单回填。
- 语音可用性测试断言缺少语音模型或 API Key 时原因包含“全局禁用”和“仅可使用键盘输入”，现在是点击语音图标后的提示文案；未点击时模板不渲染该原因。自然语言输入复用既有文字提取/回填测试；点外关闭/清空/重开、自动滚动、单行输入、按需 toast 与零阴影由类型检查、生产构建和用户真机最终确认。
- 备忘录详情/默认视图测试覆盖：清空分类为未分类、重新分配分类后数据库与 store 列表同步；从“已完成”筛选调用 `resetSmartFilter` 后回到 `pending/全部` 并只加载默认待办。分类下拉菜单层级、点外关闭、四按钮窄屏排版和真机重复点击底部备忘录入口由用户复验。
- 分类收藏/图标/倒计时测试覆盖：emoji 单 grapheme（❤️、ZWJ、1️⃣）、拒绝文字与多emoji、新增置顶/去重/数量上限、存储解析清理与删除保序；APP 图标默认常量/选项/回退均指向大脑思维清单；倒计时 urgency 在 >2h、2h、1h、30m、到点、宽限60s 的六个分级及原 memoTimeState 兼容。真机 Emoji 输入法/删除角标、默认别名安装升级迁移及 2秒/1秒/常亮观感由用户确认。
- 提示词时间/中文口语测试覆盖：最终 system prompt 包含日期/时刻白名单、禁止中文时间、只给时刻默认 today、早上10点/下午5点推断、今晚八点/明早7点 JSON、过去不改 tomorrow；并断言覆盖今儿/明儿/昨晚、两点/中文数字、半/一刻/三刻、一个半小时/跨午夜、一会儿/晚点等模糊词、标题语气礼貌词剥离、改口覆盖、口语取消和关闭提醒区分。此次加强仅作用于模型输出约束；真实 `deepseek-flash` 上报效果仍由用户联调，不能把提示词等同于确定性本地兜底。
- 新增 `tests/assistantUpdate.spec.ts` 10 个用例覆盖修改、还原及提醒偏移：协议解析；模糊 target 修改标题/分类/优先级/时间并重排提醒；`revert_previous=true` 恢复全部字段及原提醒；重复撤回保护；多候选合并；完成取消提醒并可恢复；清空字段恢复；提醒开关不删除；10:30提前20在10:10触发且正文不再含提醒说明、failed提醒reconcile；now+50相对提醒；明确事件后延后50；提前改延后后回滚原策略/原10:10提醒。旧“取消提醒不落入删除”回归保持；真实模型语义字段遵循待用户账号联调。
- 提醒偏移测试补充：迁移v12两列默认0；截图场景10:30事项提前20分钟在10:10触发，正文不再包含提醒说明；failed提醒按策略reconcile；`remind_in=50`计划与提醒均为now+50；明确事件延后50保持10:00事件而10:50提醒；AI修改提前→延后后回滚恢复原策略/原10:10提醒。提示协议断言三字段及三个示例。
- 单助手测试覆盖纯内容进便签、有时间进备忘录、缺失时间追问、精确/多候选/便签删除、UUID 幂等与内容去重、模型回复校验、虚假成功拦截、连接探测及取消提醒保护；尚未用真实模型账号完成对话联调。
- 删除语义测试覆盖真实标题上下文、饭局/吃饭/去吃饭匹配、下午/晚上时段收敛、多候选“都取消了”批量删除，以及模型误判时 APP 确定性兜底。
- 闹钟测试覆盖原生通知 ID 写回、权限失败重试、旧定时备忘录补建、主列表排除删除/触发状态、恢复后重新显示、一次性真实触发写历史、重复提醒保留历史并推进下一次，以及迁移 v10 表结构；真实系统授权、通知响铃回传与各厂商 `/models` 在线返回由真机/真实账号确认。
- 真机反馈的状态栏遮挡、备忘录/便签触摸滚动和 AI 助手切回定位问题已按根因修复并通过前端检查；当前环境无 Android 真机，最终手势与安全区显示由用户复验。
- 真机点击导航/卡片出现系统方形高亮的问题已通过全局透明 `-webkit-tap-highlight-color` 与点击焦点 outline 清理修复；自定义 `:active` 缩放、选中态和 `:focus-visible` 键盘焦点不变，最终触屏反馈由用户真机复验。
- 最新手势模型：卡片主体 0.6 秒进入拖动准备后移动即拖、四点手柄按下立即拖，其他卡片按重排预览实时让位；便签长按仅用于拖动，不再有2秒复制弹层；复制由卡片右侧按钮完成，左滑露出红色删除并吸附。长按后pointer capture和非被动touchmove阻止滚动接管；真实触屏时间门槛、滚动冲突、左滑与动态换位手感由用户确认。
- 顶部状态栏改为原生 WindowInsets 预留并设置主题色/图标外观；需要真机确认大列表顶部不会进入系统栏、浅色图标为黑色且无原生/CSS 双重留白。
- TypeScript 固定在 6.0.3：当前 `vue-tsc@3.4.4` 实测不能加载 TypeScript 7.1.2；这是保证 Vue 类型检查可运行的稳定兼容选择。
- 便签分类与恢复验证：迁移 v14 增加可空 `quick_notes.category_id` 并验证删除分类自动置空；服务集成验证便签归类、改分类、分类转移/删除同步、软删除列表、普通便签恢复回普通列表、已完成便签恢复回已完成列表、重复恢复拒绝。左上角便签图标浮层、分类横滑筛选、重启/恢复按钮及新建/详情分类选择器观感由用户真机确认。
- AI 操作卡片验证：迁移 v15 给 `ai_messages` 增加可空 `metadata`；`tests/assistantCards.spec.ts` 验证卡片序列化、旧消息/损坏元数据回退、新增备忘录/新增便签/重复添加/修改/自然语言撤回/删除均由实际回读数据生成卡片；确认与已撤回状态回写原消息并可从数据库重新解析，普通聊天正文不变。卡片浅色/深色、窄屏排版与按钮手感由用户真机确认。
- 自然语言一次点按与便签批量管理验证：识别按钮在 pointerdown 提交并主动 blur，一次点击完成收起输入法与开始识别；便签记录抽屉缩为 `min(76vw,320px)`，分组数量紧邻标题，已完成标题右侧为“清空已完成”，已删除标题右侧为“批量操作”。批量态提供全选/取消全选、删除（N）、完成与逐条勾选；`purgeDeleted(ids)` 自动测试验证仅永久删除被选中的软删除便签，普通、未选中和不存在 ID 均不受影响。`vue-tsc`、23 文件 132 用例、生产构建与 Capacitor 同步通过；首次点按收键盘、窄抽屉操作区和批量勾选触控由用户真机确认。
- 闹钟次数锁定态验证：`AlarmView.vue` 次数按钮默认白底跟随全局；展开时触发按钮与下拉选项全部白底黑字；`ringCount` 为显式 1/3 且菜单收起时绑定 `.locked` 为灰底 `#e5e7eb`、黑字 `#111827`。`chooseRingCount` 不再因有效次数等于所选值而跳过 NULL 卡片，确保“选过”与“跟随默认”区分。`tests/reminder.spec.ts` 补充全局三次时手动再选三次写显式3并重排的断言；23文件132用例、类型检查、生产构建与Capacitor同步通过，真机颜色与锁定观感由用户确认。
- AI 助手一次发送验证：`AssistantView.vue` 的 `.send-button` 在 `pointerdown` 且可发送时阻止默认焦点转移并直接提交，`send()` 主动 blur `composerInputRef` 与当前焦点；草稿清空后合成 click 不会重复发送；回车复用 `send()`，streaming 时 click 仍调用 `store.stop()`。不改会话/模型/语音/卡片数据，无数据库迁移；类型检查、23文件132用例、生产构建与Capacitor同步通过，真机首次点按和输入法收起由用户确认。
- AI 助手输入法可视区验证：`AssistantView` 用 `assistantViewportHeight` 绑定 `visualViewport.height`，监听 visualViewport/window resize，使页面、聊天滚动区与输入条随键盘高度收缩；输入框 focus 立即及 90/220/360ms 多条定时贴底，resize 后下一帧再次滚到最新消息，失焦/卸载清理任务与监听。用户仍可在键盘稳定后手动上滑历史。无数据库/模型改动；类型检查、23文件132用例、生产构建与Capacitor同步通过，真机输入法覆盖情况由用户复测。
- App 自动版本验证：基础版本 `package.json/package-lock=1.0.0`；`scripts/appVersion.mjs` 根据 `GITHUB_RUN_NUMBER/GITHUB_RUN_ATTEMPT` 输出 `versionName=1.0.<run>[.<attempt>]` 与 `versionCode=run*1000+attempt`，写 `GITHUB_ENV` 和步骤摘要；本地实测 run42/attempt1 → `1.0.42 (42001)`。`.github/workflows/android-build.yml` 在构建前执行脚本，`android/app/build.gradle` 读取注入值，本地缺省回退 `1/1.0.0`，Artifact 名称带显示/内部版本。`tests/appVersion.spec.ts` 覆盖首次、后续、重跑、下一次运行、基础主/次版本与非法参数；23文件132用例、类型检查、生产构建与Capacitor同步通过。真实 Actions 版本递增和 APK 覆盖安装待推送后用户确认。
- 便签复制与左滑验证：`useLongPressReorder` 已移除复制延迟/回调分支和2秒计时，长按只保留拖动；卡片右侧复制按钮直接调用剪贴板复制并toast。`src/utils/noteSwipe.ts` 纯函数由 `tests/reorderPreview.spec.ts` 验证位移夹紧 `[-82,0]`、右滑回弹、部分回滑与42%吸附阈值；横向主方向才进入滑动，纵向/长按拖动取消。`overflow-x:clip;overflow-y:visible` 避免裁掉拖动，红按钮未露出时透明不可点。新建便签底部改用与备忘录一致的 `.note-form-button`（最小宽88px、11×18内边距、15px圆角、13px/650字重、主色保存/描边取消、10px间距），文案统一为取消/保存。23文件132用例、类型检查、生产构建与Capacitor同步通过；真机手势方向、红按钮删除确认、剪贴板和弹层按钮观感由用户确认。
- 备份设置折叠、紧凑模式与目标复选验证：`BackupCenterPanel` 本地目录/WebDAV收进默认关闭details，摘要显示目录和WebDAV未配置/检测中/已连接/未连通；进入、保存、恢复后用真实testConnection判定，仅连接成功才可选WebDAV。类型切换直接横向显示；`BackupPanel` 三模式为39px扁平行内SVG按钮，无Emoji高卡。每范围`targets={local,webdav}`独立保存，默认本地选、WebDAV不选；未连通灰显并可点出原因。自动执行按勾选目标，全部未选不执行，一成一败记录部分错误。`DefaultBackupAutomationService`/`BackupChangeDriver` 提供30秒轮询、2.5秒去抖、回前台补做与真实写入跟踪；未加密JSON，进程关闭时下次启动补做。集成测试扩展目标断言并验证本地/WebDAV分发；23文件132用例、类型检查、生产构建与Capacitor同步通过。真机连接检测、复选框提示、Downloads/WebDAV上传与调度由用户验收。
- 当前环境未安装本地 JDK/Android SDK，未在本地执行 Gradle Release 构建；Capacitor Doctor 对“启动 Activity 写在 activity-alias”的动态图标结构存在误报，以实际 Gradle 构建为准。
- GitHub Actions 的 SDK 安装已改用 Google 官方仓库真实包名 `platforms;android-37.0` 与 `build-tools;37.0.0`，修复 `Failed to find package 'platforms;android-37'`；最新 Runner 结果以推送后为准。
- 本次提醒偏移/提示词/数据库v12及之前修改、图标、收藏、倒计时改动的 APK 构建结果以推送后的 GitHub Actions 为准。真实 `deepseek-flash` 对 `remind_before/after/in` 字段的遵循仍需用户用上述三类句子联调；APP 已对结构化字段、互斥、范围、触发时间和持久化做确定性校验。当前本地没有 JDK/Android SDK，未执行 Java 编译；真机到点响铃/锁屏/重启恢复、emoji输入法、脑图标迁移、倒计时观感等仍由用户验收。
- 根目录 README 已调整为外部使用者视角，仅保留功能亮点、下载/首次配置、使用示例、隐私、开发命令与文档入口；本地链接检查全部存在。
