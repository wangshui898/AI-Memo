# 需求校验与追踪

> 更新日期：2026-12-26
> 基准：V4.3《AI 智能备忘录 APP — 产品需求与技术实施方案》
> 说明：本表记录需求到实现位置的映射；实际构建、真机与真实账号验收状态以 [项目状态](PROJECT_STATUS.md) 为准。

本表把 V4.3 的 P0/P1/P2 能力与当前实现逐项对应。代码开发已完成，并已按用户后续要求加入便签、统计、回收站、备忘录手动表单精简、纯文字自然语言填表、默认思维清单图标、分类自定义 Emoji 收藏、倒计时分级呼吸与 NaviX 风格视觉优化；剩余工作为 GitHub Actions 构建和用户手动验收。

技术工具链按用户 2026-12-26 的最新指示整体升级，覆盖 V4.3 原文中的 Node 20 / JDK 21 / SDK 35 立项数值：当前为 Node.js 24 LTS、npm 12.2.3、JDK 25、Android SDK 37、Gradle 9.8.2、AGP 9.4.1、Capacitor 9.2.1、Vite 8.4.6、Vue Router 5.7.7、Pinia 4.1.1、TypeScript 6.0.3 与 Vitest 5.1.2。

助手产品规则同样按用户最新明确指示覆盖 V4.3 旧设计：只保留一个“备忘录智能体”，设置入口/页面标题为“智能体设置”，删除多智能体路由与独立提示词配置；模型只理解自然语言并返回结构化参数，APP 负责校验、追问、执行、UUID 幂等和回读。语音识别是独立的输入服务，不是第二个智能体；录音由云端语音识别模型转成文字后，直接作为普通用户消息显示并持久化，再交给这唯一的备忘录智能体。只有内容的简单记忆进便签，有具体日期时间的内容进备忘录，唯一精确匹配的删除直接软删除，多候选先让用户选择。

| 需求章节 | 核心要求 | 实现位置 | 状态 |
| --- | --- | --- | --- |
| 1 产品定位 | 本地优先、AI 驱动、自然语言、智能分类、定时提醒 | README、`src/database`、`src/ai` | 已实现 |
| 2 技术架构 | Vue3 + TS + Vite + Capacitor + SQLite，Service 唯一写入通道 | `src/services`、`src/database` | 已实现 |
| 2.3 安全 | HTTPS、域名白名单、密钥隔离、零直连数据库 | `aiClient.ts`、`secretStore.ts`、`SecureStoragePlugin.java` | 已实现，HTTPS 与白名单待真机复核 |
| 3 页面导航与默认图标 | 四入口底部导航；头像进入设置；APP 图标设置位于统计前/倒数第三并显示当前缩略图。默认 `brain`“思维清单”统一到 Manifest 启用 brain 别名/Application 图标、JS 默认与回退、原生 setIcon fallback/旧别名迁移；启动同步原生，未主动选过图标的旧用户迁移为思维清单，明确选择 default/glow 的保留，切换仍写原生与本地存储 | `BottomNav.vue`、`TopBar.vue`、`SettingsView.vue`、`AppIconPanel.vue`、`appIcons.ts`、`iconBridge.ts`、`MainActivity.java`、`AndroidManifest.xml`、`DynamicIconPlugin.java` | 默认常量/选项/回退测试通过；Manifest 编译、安装/升级别名保持和桌面显示待 Runner/真机验证 |
| 3 / 6 时间分级与导航体验 | 倒计时每秒响应并分级：>2h普通；≤2h且>1h 2秒呼吸；≤1h且>30m 1秒呼吸；≤30m深红常亮；到点当分钟常亮；满60秒过期刷新。底部导航不透明、搜索38px；文字输入聚焦时全局隐藏底栏，视口恢复/失焦复位；主页默认全部，按钮/设置/卡片统一适度按压缩放亮度反馈 | `memoTimeState.ts`、`MemoCard.vue`、`MemoHomeView.vue`、`BottomNav.vue`、`useKeyboardVisibility.ts`、`styles/main.css` | urgency/默认筛选回归通过；真机2秒/1秒呼吸、键盘隐藏及按压手感由用户复验 |
| 3 / 6 助手页布局与状态 | 环形历史图标位于38px搜索栏前；移除页内标题；原位置为30px高迷你具体模型入口（品牌图标20px），248×190px下拉含22px刷新按钮；选择持久化到唯一智能体；无模型/缺Key/运行时失败红字提示仍可手记。底部对话框固定单行：语音图标 + `<input type=text>` + 发送/停止，可直接输入并发送；外层/输入/语音/发送按钮零阴影，仅外层边框聚焦换色 | `TopBar.vue`、`AssistantView.vue`、`assistant.ts`、`assistantAvailability.ts`、`ModelBrandIcon.vue` | 已实现并通过类型检查/构建及模型切换/提示测试；单行高度、零阴影与真机视觉待确认 |
| 3 / 6 语音输入与按需提示 | 语音识别不新增第二个智能体，配置在“模型配置 → 语音识别模型”。AI 助手输入条的语音图标始终显示，可直接键盘输入发送。模型可用时点击图标开始录音，录音中单行输入只显示状态；未配置/无 Key/停用时初始不提示，只有点击图标才用临时浮层 toast 显示不可用原因（约4.5秒/输入提前收起），不调用录音。点按开始/结束录音，原生 `AudioRecord` 只在内存生成临时 WAV；转写后释放音频并先写 SQLite 再交备忘录智能体 | `AudioRecorderPlugin.java`、`audioRecorderBridge.ts`、`speechInputService.ts`、`modelPresets.ts`、`assistant.ts`、`AssistantView.vue` | FormData/鉴权/错误/可用性原因/持久化测试通过；单行模板、按需 toast、外层/发送按钮零阴影经类型检查和构建；真机触控、麦克风与真实云端转写待 Runner/账号验收 |
| 3 / 6 备忘录自然语言快捷填表 | 手动新增页不再使用录音图标/语音气泡；标题右侧显示方形微信式双气泡图标并标注“识别自然语言”。点击后底部弹出单行横向输入条，尾部是 AI 星芒识别按钮，只接收输入法文字，不录音。打开时全屏透明关闭层覆盖其余区域，点击输入框外任何位置/取消/再次点识别只关闭并丢弃未提交文字，不穿透点击下层，重新打开为空；只有点击星芒提交才回填标题、三行内容、分类、优先级、时间、提醒并滚动到“取消 / 保存”，保存后才写摘要历史 | `NaturalLanguageMemoPrompt.vue`、`MemoEditorView.vue`、`memoVoiceService.ts`、`tests/voice.spec.ts` | 类型检查/生产构建通过；自动填表复用现有提取/回填测试；点外关闭/清空重开、弹层位置、滚动落点与一屏效果待用户真机确认 |
| 4 备忘录与分类 | 统计、分类筛选、搜索、列表、详情、CRUD；详情分类下拉与返回列表保持。分类管理图标弹窗关闭旁新增“＋”输入条，可收藏任意单个 emoji（变体/国旗/肤色/ZWJ），存 SQLite `category.custom_icons.v1`，新增项置顶、带删除角标、去重/上限36，删除只移出收藏不改已保存分类；72 个预设保留。卡片完成/重启/喇叭/长按排序保持 | `memoService.ts`、`categoryService.ts`、`categoryIcons.ts`、`MemoDetailView.vue`、`CategoryManager.vue`、`category-manager.css`、`MemoCard.vue`、`MemoHomeView.vue`、`useLongPressReorder.ts` | emoji 校验/新增置顶/解析去重/删除纯函数测试通过，构建通过；Android emoji 输入法、角标触控与 settings 持久化真机待确认 |
| 4 回收站批量清理（后续优化） | “已过期/已完成”标题右侧“一键清空”经带数量确认，按当前分类筛选将对应视图全部记录软删除到“已删除”并取消原生提醒，不跟随搜索词；已完成恢复后仍回已完成。“已删除”批量选择→删除（N）→确认永久删除，仅允许已软删除记录并保留真实历史，批量态禁用拖拽 | `MemoHomeView.vue`、`MemoCard.vue`、`stores/memo.ts`、`memoService.ts`、`contracts.ts`、`tests/memoCompletion.spec.ts` | 类型检查、107用例与构建通过；分类内清空scope、取消提醒、恢复/永久删除隔离均通过；真机按钮/确认由用户确认 |
| 6.5 / 4 / 8 历史记录清理（后续优化） | AI 历史每条会话后删除图标、右下角清空记录；删除/清空事务同步会话、级联消息及关联账本，独立操作与业务数据保留，回复生成时禁用。闹钟已提醒单条删除/清空只删 `reminder_fires` 不影响备忘录/后续提醒。已完成便签已有单条删除图标故只加清空记录，仅软删除归档项 | `AssistantView.vue`、`AlarmView.vue`、`NotesView.vue`、`HistoryDeleteButton.vue`、`HistoryClearButton.vue`、`conversationService.ts`、`reminderService.ts`、`quickNoteService.ts`、`tests/historyCleanup.spec.ts` | 类型检查、107用例与构建通过；数据隔离回归通过；真机布局/空状态由用户确认 |
| 4.2 新建与编辑 | 标题必填、三行内容、分类、优先级、时间提醒分三张毛玻璃卡；玻璃选择行/箭头/焦点/胶囊按钮，统一深色主题。表单不读取/提交/显示备注，自然语言偏移随保存写入；取消/保存固定底部，尽量一屏显示 | `memoService.ts`、`MemoEditorView.vue`、`MemoDetailView.vue`、`memoVoiceService.ts` | 类型检查/生产构建通过；毛玻璃层次、一屏高度、软键盘与真机观感由用户确认 |
| 3 / 4.2 / 6 提前提醒兜底与备注收口（后续优化） | 针对真机模型漏填 `remind_before_minutes:null` 且把“提前20分钟提醒”放进旧备注：固定 JSON、`AssistantPlan`、`clear_fields`、语音草稿、表单、详情彻底移除备注通道，解析器忽略模型旧 `remarks`，新 AI 不再写入备注。`applyExplicitAdvanceReminder` 在模型后按原话识别带提醒语义的明确提前时长，支持中文/阿拉伯数字、半小时/一刻钟/一个半小时/小时/分钟/天，纠正漏填/误填 before 并清除冲突 after/in，剥离误写 title/content 的从句；无提醒语义的“提前20分钟出发”不触发。主聊天创建/更新与手动自然语言共用；后者保存偏移并按实际触发时间注册 | `utils/reminderOffset.ts`、`assistantProtocol.ts`、`chatService.ts`、`assistantOperationService.ts`、`memoVoiceService.ts`、`MemoEditorView.vue`、`MemoDetailView.vue`、`tests/reminderOffset.spec.ts`、`tests/assistantUpdate.spec.ts`、`tests/voice.spec.ts` | 类型检查、107 用例与 Web 构建通过；纯函数3用例、截图创建/更新集成、语音草稿验证通过；真实模型与真机卡片/详情/到点响铃由用户确认 |
| 4.3 TimeParser 与 APP 内置时间协议 | 模型禁止返回最终时间戳；APP 按固定 `now` 与本地时区换算，缺日期/时间、时间模糊或过去时追问。固定协议要求 `date_expr` 仅 `today/tomorrow/yesterday/YYYY-MM-DD/null`、`time_expr` 仅24小时制 `HH:mm/null`；只给时刻默认今天，未说上下午按当前本地时间推断最近合理未来（10点开会/5点接孩子），今晚八点→today20:00、明早7点→tomorrow07:00；已过去不改明天。内置儿化日期、中文数字、半/一刻/三刻/差几分、相对时长跨午夜、模糊时间不猜、标题去语气词、改口覆盖、口语取消/关提醒区分，不依赖远程提示词 | `timeParser.ts`、`assistantProtocol.ts`、`chatService.ts`、`tests/assistant.spec.ts`、`tests/phase3.spec.ts` | 内置协议与 system prompt 测试通过；通用时间表达式仍由模型归一化，显式提前提醒另有确定性原话兜底；真实模型其余口语遵循效果由用户联调 |
| 5 智能分类 | 三路加权、阈值可配、三按钮确认、持久化倒计时 | `classificationService.ts`、`ClassificationCard.vue` | 已实现；Q-003、Q-004 已解决 |
| 6 助手与对话 | 单一助手/单次非流式/固定JSON/追问/取消与查询语义/多候选保持；自然语言修改单条备忘录：标题、内容、分类、时间、优先级、完成重启、单提醒开关；模型备注字段被忽略。主要事项模糊匹配，唯一直接改、多条列序号；合并多轮 updateArgs；只改日期保留时刻、只改时刻保留日期；逐字段回读并同步提醒。修改成功回复提示“如果不是你想要的结果，可以撤回本次修改。”并显示按钮“撤回本次修改”。模型每次返回布尔 `revert_previous` 分析整句撤回意图（不按关键词硬匹配，正常“不是明天是后天”为false），APP只按该值还原本次字段及提醒。仍不支持批量修改/重复规则 | `assistantProtocol.ts`、`chatService.ts`、`assistantOperationService.ts`、`AssistantView.vue`、`tests/assistantUpdate.spec.ts`、`tests/phase3.spec.ts` | 类型/构建通过；12个更新/还原/兜底/备注隔离用例通过；真实 `deepseek-flash` 其他语义稳定性、按钮真机观感待用户验收 |
| 6.3 模型配置 | 模型配置分“对话模型（必配）/语音识别模型（语音输入必配）”两页签，`purpose` 区分且各自维护默认/启停。对话模型提供 27 品牌图标与在线 `/models` 刷新；语音模型提供 OpenAI、硅基流动、智谱 GLM-ASR、Z.ai、Groq 与自定义兼容接口，只填 API Key，另可配置单次最长 30/60/120 秒和识别语言。缺少配置时红字说明不可用功能；AI 助手只列对话模型 | `migrations.ts`、`modelService.ts`、`ModelManager.vue`、`assistant.ts`、`AssistantView.vue`、`ModelBrandIcon.vue`、`modelPresets.ts`、`modelIcons.ts`、`speechInputService.ts` | 用途迁移、独立默认、FormData 请求/错误测试通过；真实厂商接口与密钥待账号验证 |
| 6.4 预设智能体 | 用户最新指示取代六智能体方案：只初始化 `builtin-general`“备忘录智能体”，设置里叫“智能体设置”，旧记录归档不参与运行；语音识别是 `SpeechInputService` 输入服务，不提供第二个可配置智能体 | `agentService.ts`、`SettingsView.vue`、`AssistantConfig.vue`、`speechInputService.ts`、`audioRecorderBridge.ts` | 已实现单一智能体与职责/流程说明；对话模型下拉仅取 `purpose='chat'` |
| 7 提示词 | “智能体设置”集中管理本地兜底/远程开关/代理/版本与失败记录；固定APP协议最高优先。发现的时间理解/输出格式问题直接修复APP内置协议与测试；远程个性提示词仅作发版后的轻量补丁和兜底，不承载硬规则。`prompts/memo-agent.json`同步为 `2026.12.26.2` 个性文案 | `AssistantConfig.vue`、`assistantProtocol.ts`、`promptService.ts`、`promptRemoteService.ts`、`main.ts`、`prompts/memo-agent.json`、`prompts/README.md` | 内置协议/提示词组装测试通过；远程仅补充，未配置远程亦生效；真实GitHub/模型效果待用户验证 |
| 8 原生提醒与设置 | `setAlarmClock(AlarmClockInfo)`系统闹钟调度；`ReminderRingService` mediaPlayback前台服务用USAGE_ALARM直接播放系统默认闹钟铃声+震动15秒；共享高优先级FullScreenIntent通知与原生全屏页；通知权限不再拒绝落库，精确闹钟仍硬性。默认/方式/1或3次/间隔、喇叭、真实历史及提前/延后/相对时间策略保持 | `NativeReminderPlugin.java`、`ReminderReceiver.java`、`ReminderRescheduler.java`、`ReminderRingService.java`、`ReminderNotifications.java`、`ReminderChannels.java`、`ReminderAlarmActivity.java`、`AndroidManifest.xml`、`alarmSettingsService.ts`、`reminderService.ts` | JS单测/构建通过；新增Java因当前无本地JDK仅由GitHub Actions编译，真实锁屏/后台/权限/连续三次响铃由用户真机确认 |
| 4 / 8 / 3 本轮界面与手势优化（后续优化） | 新增页毛玻璃分区；便签列表点击进入 `/notes/:id` 独立详情并支持编辑/完成/删除；全局长按卡片0.6秒进入拖动准备、四点手柄立即拖动、实时让位动画与乐观重排；便签静止2秒复制正文+toast；全局按钮/设置/卡片 `.965` 按压缩放反馈；分类统计6张横向卡，全部黑色选中、分类scope统计与清空联动 | `MemoEditorView.vue`、`NotesView.vue`、`NoteDetailView.vue`、`useLongPressReorder.ts`、`clipboard.ts`、`MemoHomeView.vue`、`memoService.ts`、`stores/memo.ts`、`styles/main.css`、`BottomNav.vue`、`tests/reorderPreview.spec.ts`、`tests/memoCompletion.spec.ts` | 类型检查、19文件107用例与构建通过；统计scope/让位计算自动验证；毛玻璃、详情、键盘隐藏、触感/复制/横滑由用户真机确认 |
| 8.2 注册流程 | 先保存备忘录再注册，失败不丢事项 | `reminderService.ts`、`MemoEditorView.vue` | 已实现 |
| 9 操作日志与撤销 | 手动操作撤销日志；AI 独立 `assistant_operations` 账本、UUID幂等、写入/删除/修改回读、内容去重。update payload 保存 before/reminderBefore/updatePatch，支持仅恢复本次AI改过字段和提醒 | `operationService.ts`、`assistantOperationService.ts`、`tests/assistantUpdate.spec.ts` | 已实现并覆盖字段修改、完成取消提醒、提醒重排、清空恢复、多候选、重复撤回保护 |
| 10 数据库 | 12张核心表及便签/统计/助手账本/提醒历史/模型用途/提醒偏移扩展，外键/唯一约束、迁移v1-v12 | `migrations.ts` | 已实现；v9操作字段、v10历史、v11模型purpose、v12 memo.remind_before/after_minutes默认0均有迁移测试 |
| 11 备份/WebDAV | JSON 备份、版本与完整性校验、PBKDF2+AES-256-GCM 加密恢复、WebDAV 基础与冲突比较 | `backupService.ts`、`webdavService.ts` | 已实现，真实账号联调由用户完成 |
| 12 CI/CD | Node24 / npm12 / JDK25 / SDK37，Gradle 9.8.2 / AGP 9.4.1 / Capacitor 9.2.1；Actions 升级到 Node24 兼容稳定版，Release 固定签名 | `.github/workflows/android-build.yml`、`.github/workflows/generate-keystore.yml`、`android/`、`package.json` | 已完成升级，前端检查通过；Android Runner 结果由用户确认 |
| 13 验收 | 本轮毛玻璃新增页、便签详情、分类统计联动、0.6秒拖动/四点立即拖动/实时让位/2秒复制、键盘隐藏底栏、统一按压、系统setAlarmClock/原生铃声服务FGS；及既有提前兜底/备注收口/语音/历史/倒计时等 | `tests/` | 类型检查、19个文件107个用例、Vite8构建与Capacitor同步通过；统计scope和让位纯函数自动验证；真实模型、系统闹钟Java编译与真机手势/响铃/权限/外观由用户确认 |

## 校验结论

功能、视觉与单助手受控闭环代码已完成并通过本地自动化验证。尚未由当前开发会话完成的验证：

- GitHub Actions 对最新原生铃声服务/setAlarmClock、便签详情、动态拖动、毛玻璃与统计等改动的 npm12 安装、类型检查、107 个测试、Vite8 Web 构建和 Gradle9/AGP9 签名 Release 构建结果。
- 用户手动真机验收：通知、精确闹钟、开机恢复、默认安装/升级后桌面图标为思维清单且曾选过蓝色/霓虹的用户保留原选择、图标页三项可切换、分类 Emoji 弹窗“＋”收藏/输入法/置顶/删除角标与重开持久化、2小时内2秒呼吸/1小时内1秒/30分钟内常亮/到点与过期、未配语音点击图标提示和配好后录音、AI 对话框单行零阴影、自然语言点外清空重开与自动填表、签名升级安装等既有真机项。
- 用户使用真实 OpenAI 兼容模型验证“记得买牛奶进便签、有时间进备忘录、缺时间追问、取消饭局直接软删除、多候选选择、重复请求不重复写入”等实际对话；WebDAV 仍需真实账号联调。
- 用户用真实 `deepseek-flash` 验证早上8:30“10点去开会”→今天10:00、下午15:00“5点接孩子”→今天17:00、18:09“晚上八点烤蛋挞”→今天20:00、18:10“明早7点烤蛋挞”→明天07:00，以及“三点一刻/两个小时后/晚点提醒我/帮我记一下/去不了了”等口语。提示词是概率约束；若模型仍不遵守，下一步应实现 APP 内确定性归一化。
- 用户用真实模型验证修改：“把交报告改到明天下午三点”“把吃药标记为完成”“把项目周会归到工作分类”“把吃药的闹钟关掉”等；再点“撤回本次修改”或输入“刚才改的那个不对，我要原来那个”等不同说法确认 `revert_previous=true` 自动恢复字段/完成态/提醒，并确认“不是明天，是后天”不会被误判成撤回。
- 用户用真实模型验证提醒：“明天10点半送孩子补英语，提前20分钟提醒我”现在即使模型漏填 before，也必须由APP原话兜底得到 `remindBeforeMinutes=20`、回复含“提前20分钟/10:10”、详情无备注且10:10真实响铃；“提前半小时叫我/提早一小时提醒/提前一刻钟通知我/提前一个半小时提醒”等口语需同样验证。“明天10点开会，结束后50分钟提醒”应在10:50响；“我一会去打球，50分钟之后提醒我”应在当前时间+50响；同时确认卡片/闹钟栏显示时间、取消/重开/重启恢复保持策略。
- 用户真机复验：详情分类下拉展开方向/点外关闭/已停用当前项、选择后详情与列表同步、返回列表按钮窄屏排版，以及点过今日待办后再次点击底部备忘录、切到闹钟再返回都恢复“全部”且取消统计高亮。
- 用户真机复验：已过期/已完成标题“一键清空”的确认文案与条数、清空后“已删除”统计和列表、已完成恢复；回收站“批量处理/全选/删除（N）/完成”的布局与触控，以及永久删除确认。自动化已验证数据与提醒行为，不替代真机界面验收。
- 用户真机复验：AI 历史每条右侧删除图标与右下角“清空记录”、闹钟“已提醒”单条删除与右下角“清空记录”、已完成便签右下角“清空记录”的位置、触控、确认弹窗、清空后空状态；同时确认清空聊天后已创建备忘录/便签仍在、清空提醒历史后有效闹钟与后续重复提醒仍在、清空已完成便签后普通便签仍在。
- 用户真机复验本轮：新增/编辑页毛玻璃分区；便签列表进入详情并可编辑/完成/删除；输入时底栏隐藏、收起键盘恢复；各类按钮/设置/卡片统一按压；卡片按住0.6秒移动拖动、四点手柄立即拖、其他卡片实时让位；便签静止2秒复制正文且不会误入详情；统计6卡横滑、全部黑底、切分类后6项数字与列表/清空范围同分类。
- 用户真机重点验收原生闹钟：允许精确/通知/全屏权限后设置1分钟后提醒，确认状态栏出现系统闹钟标记、到点直接播放系统默认闹钟铃声并震动、全屏页可关闭且铃声停止；再测仅震动/静音、连续三次间隔、通知权限拒绝仍响铃、取消/完成/删除立即停声、锁屏/后台/重启/改时区。若Runner编译或厂商后台限制失败，按日志继续修。

上述验收由用户执行，不因文档更新而视为已通过。
