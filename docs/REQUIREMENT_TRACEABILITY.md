# 需求校验与追踪

> 更新日期：2026-12-26
> 基准：V4.3《AI 智能备忘录 APP — 产品需求与技术实施方案》
> 说明：本表记录需求到实现位置的映射；实际构建、真机与真实账号验收状态以 [项目状态](PROJECT_STATUS.md) 为准。

本表把 V4.3 的 P0/P1/P2 能力与当前实现逐项对应。代码开发已完成，并已按用户后续要求加入便签、统计、回收站、备忘录手动表单精简、纯文字自然语言填表、三套新 APP 图标与 NaviX 风格视觉优化；剩余工作为 GitHub Actions 构建和用户手动验收。

技术工具链按用户 2026-12-26 的最新指示整体升级，覆盖 V4.3 原文中的 Node 20 / JDK 21 / SDK 35 立项数值：当前为 Node.js 24 LTS、npm 12.2.3、JDK 25、Android SDK 37、Gradle 9.8.2、AGP 9.4.1、Capacitor 9.2.1、Vite 8.4.6、Vue Router 5.7.7、Pinia 4.1.1、TypeScript 6.0.3 与 Vitest 5.1.2。

助手产品规则同样按用户最新明确指示覆盖 V4.3 旧设计：只保留一个“备忘录智能体”，设置入口/页面标题为“智能体设置”，删除多智能体路由与独立提示词配置；模型只理解自然语言并返回结构化参数，APP 负责校验、追问、执行、UUID 幂等和回读。语音识别是独立的输入服务，不是第二个智能体；录音由云端语音识别模型转成文字后，直接作为普通用户消息显示并持久化，再交给这唯一的备忘录智能体。只有内容的简单记忆进便签，有具体日期时间的内容进备忘录，唯一精确匹配的删除直接软删除，多候选先让用户选择。

| 需求章节 | 核心要求 | 实现位置 | 状态 |
| --- | --- | --- | --- |
| 1 产品定位 | 本地优先、AI 驱动、自然语言、智能分类、定时提醒 | README、`src/database`、`src/ai` | 已实现 |
| 2 技术架构 | Vue3 + TS + Vite + Capacitor + SQLite，Service 唯一写入通道 | `src/services`、`src/database` | 已实现 |
| 2.3 安全 | HTTPS、域名白名单、密钥隔离、零直连数据库 | `aiClient.ts`、`secretStore.ts`、`SecureStoragePlugin.java` | 已实现，HTTPS 与白名单待真机复核 |
| 3 页面导航 | 四入口底部导航；备忘录 / AI 助手 / 闹钟 / 便签，头像进入设置；APP 图标设置位于统计前/倒数第三，列表行直接显示当前真实图标缩略图 | `BottomNav.vue`、`TopBar.vue`、`SettingsView.vue`、`AppIconPanel.vue`、`appIcons.ts`、`NotesView.vue` | 已按用户新版改版实现，真机桌面切换待复验 |
| 3 / 6 体验细节 | 备忘录时间每秒响应：2小时内深红呼吸、到点60秒红色常驻、满60秒自动已过期并刷新列表/统计；底部导航完全不透明主题渐变；其余搜索38px/图标统一、不透明渐层、状态栏等保持。备忘录主页默认视图标题为“全部”，`resetSmartFilter` 在挂载和每次点击底部“备忘录”（包括已在该页重复点击）时取消旧统计；去闹钟/便签再返回也恢复全部，不保留旧统计高亮 | `memoTimeState.ts`、`MemoCard.vue`、`MemoHomeView.vue`、`memo.ts`、`memoService.ts`、`BottomNav.vue`、`styles/main.css` | 时间状态机/边界与默认筛选重置测试通过；真机动态视觉、底部透字及重复点击恢复全部待复验 |
| 3 / 6 助手页布局与状态 | 环形历史图标位于38px搜索栏前；移除页内标题；原位置为30px高迷你具体模型入口（品牌图标20px），248×190px下拉含22px刷新按钮；选择持久化到唯一智能体；无模型/缺Key/运行时失败红字提示仍可手记。底部对话框固定单行：语音图标 + `<input type=text>` + 发送/停止，可直接输入并发送；外层/输入/语音/发送按钮零阴影，仅外层边框聚焦换色 | `TopBar.vue`、`AssistantView.vue`、`assistant.ts`、`assistantAvailability.ts`、`ModelBrandIcon.vue` | 已实现并通过类型检查/构建及模型切换/提示测试；单行高度、零阴影与真机视觉待确认 |
| 3 / 6 语音输入与按需提示 | 语音识别不新增第二个智能体，配置在“模型配置 → 语音识别模型”。AI 助手输入条的语音图标始终显示，可直接键盘输入发送。模型可用时点击图标开始录音，录音中单行输入只显示状态；未配置/无 Key/停用时初始不提示，只有点击图标才用临时浮层 toast 显示不可用原因（约4.5秒/输入提前收起），不调用录音。点按开始/结束录音，原生 `AudioRecord` 只在内存生成临时 WAV；转写后释放音频并先写 SQLite 再交备忘录智能体 | `AudioRecorderPlugin.java`、`audioRecorderBridge.ts`、`speechInputService.ts`、`modelPresets.ts`、`assistant.ts`、`AssistantView.vue` | FormData/鉴权/错误/可用性原因/持久化测试通过；单行模板、按需 toast、外层/发送按钮零阴影经类型检查和构建；真机触控、麦克风与真实云端转写待 Runner/账号验收 |
| 3 / 6 备忘录自然语言快捷填表 | 手动新增页不再使用录音图标/语音气泡；标题右侧显示方形微信式双气泡图标并标注“识别自然语言”。点击后底部弹出单行横向输入条，尾部是 AI 星芒识别按钮，只接收输入法文字，不录音。打开时全屏透明关闭层覆盖其余区域，点击输入框外任何位置/取消/再次点识别只关闭并丢弃未提交文字，不穿透点击下层，重新打开为空；只有点击星芒提交才回填标题、三行内容、分类、优先级、时间、提醒并滚动到“取消 / 保存”，保存后才写摘要历史 | `NaturalLanguageMemoPrompt.vue`、`MemoEditorView.vue`、`memoVoiceService.ts`、`tests/voice.spec.ts` | 类型检查/生产构建通过；自动填表复用现有提取/回填测试；点外关闭/清空重开、弹层位置、滚动落点与一屏效果待用户真机确认 |
| 4 备忘录与分类 | 统计、分类筛选、搜索、列表、详情、CRUD；未分类卡片下拉选分类；详情页分类改为下拉（未分类/启用分类/保留已停用当前项、当前勾选、点外关闭、选择即保存刷新详情），操作区增加“返回列表”按钮；分类管理紧凑设置行与 72 Emoji 弹窗保持；文字完成/重启、闹钟喇叭、长按排序保持 | `memoService.ts`、`categoryService.ts`、`MemoDetailView.vue`、`CategoryManager.vue`、`category-manager.css`、`MemoCard.vue`、`MemoHomeView.vue`、`useLongPressReorder.ts` | store 分类更新与默认筛选重置测试通过、构建通过；分类下拉定位/窄屏四按钮与图标弹窗触控待真机确认 |
| 4.2 新建与编辑 | 标题必填、简短三行内容、分类、日期、优先级；手动表单不显示备注但保留旧字段，按 id 定位只改明确字段。新增与编辑底部均为“取消 / 保存”，移除滑动保存和新增页语音气泡，压缩间距让内容尽量一屏显示 | `memoService.ts`、`MemoEditorView.vue`、`NaturalLanguageMemoPrompt.vue` | 已实现并通过类型检查/构建；一屏高度和真机软键盘避让由用户复验 |
| 4.3 TimeParser | 模型禁止返回最终时间戳；APP 按固定 `now` 与本地时区换算，缺日期/时间、时间模糊或过去时追问，补齐后才写入 | `timeParser.ts`、`assistantProtocol.ts`、`chatService.ts`、`tests/assistant.spec.ts` | 已实现，按新协议验证 |
| 5 智能分类 | 三路加权、阈值可配、三按钮确认、持久化倒计时 | `classificationService.ts`、`ClassificationCard.vue` | 已实现；Q-003、Q-004 已解决 |
| 6 助手与对话 | 单一助手、单次非流式参数理解、固定 JSON 协议、缺参追问、取消时参考真实标题做语义匹配、时段收敛、多候选单选/全部取消、APP 真实结果回复 | `assistantProtocol.ts`、`chatService.ts`、`assistantOperationService.ts`、`AssistantView.vue` | 已按用户最新指示重构并优化取消语义 |
| 6.3 模型配置 | 模型配置分“对话模型（必配）/语音识别模型（语音输入必配）”两页签，`purpose` 区分且各自维护默认/启停。对话模型提供 27 品牌图标与在线 `/models` 刷新；语音模型提供 OpenAI、硅基流动、智谱 GLM-ASR、Z.ai、Groq 与自定义兼容接口，只填 API Key，另可配置单次最长 30/60/120 秒和识别语言。缺少配置时红字说明不可用功能；AI 助手只列对话模型 | `migrations.ts`、`modelService.ts`、`ModelManager.vue`、`assistant.ts`、`AssistantView.vue`、`ModelBrandIcon.vue`、`modelPresets.ts`、`modelIcons.ts`、`speechInputService.ts` | 用途迁移、独立默认、FormData 请求/错误测试通过；真实厂商接口与密钥待账号验证 |
| 6.4 预设智能体 | 用户最新指示取代六智能体方案：只初始化 `builtin-general`“备忘录智能体”，设置里叫“智能体设置”，旧记录归档不参与运行；语音识别是 `SpeechInputService` 输入服务，不提供第二个可配置智能体 | `agentService.ts`、`SettingsView.vue`、`AssistantConfig.vue`、`speechInputService.ts`、`audioRecorderBridge.ts` | 已实现单一智能体与职责/流程说明；对话模型下拉仅取 `purpose='chat'` |
| 7 提示词 | “模型配置”独立入口保留；“智能体设置”集中管理本地兜底提示词、远程拉取开关/HTTPS地址/代理、成功版本与失败记录、只读最终预览。固定APP协议最高优先，远程仅替换个性段；后台失败静默保留上次成功/本地/默认 | `AssistantConfig.vue`、`assistantProtocol.ts`、`promptService.ts`、`promptRemoteService.ts`、`main.ts`、`prompts/memo-agent.json` | 已实现并通过模拟响应测试；真实GitHub/代理网络待真机验证 |
| 8 原生提醒与设置 | AlarmManager + `USAGE_ALARM` 响铃流 + FullScreenIntent 原生全屏闹钟页；Android14+全屏权限入口；全局默认/方式/1或3次/间隔、喇叭开关、真实历史；第三方不可静默写入系统时钟，明确由APP系统级闹钟承担 | `alarmSettingsService.ts`、`reminderService.ts`、`reminderBridge.ts`、`NativeReminderPlugin.java`、`ReminderReceiver.java`、`ReminderChannels.java`、`ReminderAlarmActivity.java`、`ReminderRescheduler.java`、`AlarmSettingsPanel.vue`、`MemoCard.vue`、`AlarmView.vue` | JS桥参数通过；Java全屏页、后台/锁屏触发、闹钟音量与全屏权限待 Runner/真机验收 |
| 8.2 注册流程 | 先保存备忘录再注册，失败不丢事项 | `reminderService.ts`、`MemoEditorView.vue` | 已实现 |
| 9 操作日志与撤销 | 手动操作撤销日志；AI 独立 `assistant_operations` 账本、UUID 幂等、写入/删除回读、内容去重 | `operationService.ts`、`assistantOperationService.ts` | 已实现并覆盖场景测试 |
| 10 数据库 | 12 张核心表及便签/统计/助手账本/闹钟真实触发历史/模型用途扩展，外键/唯一约束、版本化迁移 v1-v11 | `migrations.ts` | 已实现；v9 操作字段、v10 `reminder_fires`、v11 `ai_models.purpose` 与旧行默认 `chat` 均有迁移测试 |
| 11 备份/WebDAV | JSON 备份、版本与完整性校验、PBKDF2+AES-256-GCM 加密恢复、WebDAV 基础与冲突比较 | `backupService.ts`、`webdavService.ts` | 已实现，真实账号联调由用户完成 |
| 12 CI/CD | Node24 / npm12 / JDK25 / SDK37，Gradle 9.8.2 / AGP 9.4.1 / Capacitor 9.2.1；Actions 升级到 Node24 兼容稳定版，Release 固定签名 | `.github/workflows/android-build.yml`、`.github/workflows/generate-keystore.yml`、`android/`、`package.json` | 已完成升级，前端检查通过；Android Runner 结果由用户确认 |
| 13 验收 | 实时备忘录时间/宽限分钟、不透明底栏、原生全屏闹钟与权限、便签/分类、详情分类下拉/返回列表/默认全部、模型用途与云端语音按需提示、自然语言新增点外清空、AI 单行输入与整条零阴影、用户消息先持久化、提示词、闹钟配置等 | `tests/` | 类型检查、15 个文件 74 个用例、Vite8 构建与 Capacitor 同步通过；单行输入/按需 toast/零阴影/点外清空重开、详情菜单与重复点按真机观感、Java录音/全屏响铃、真实厂商接口由用户确认 |

## 校验结论

功能、视觉与单助手受控闭环代码已完成并通过本地自动化验证。尚未由当前开发会话完成的验证：

- GitHub Actions 对最新详情分类/默认筛选/模型用途/云端语音/原生 `AudioRecorderPlugin` 的 npm12 安装、类型检查、74 个测试、Vite8 Web 构建和 Gradle9/AGP9 签名 Release 构建结果。
- 用户手动真机验收：通知、精确闹钟、开机恢复、未配语音模型时直接键盘输入且不提示、点击前置语音图标才弹临时不可用说明、配好后点击录音/结束、麦克风授权与内存 WAV 录音、各家语音识别模型 API Key 与真实转写、AI 对话框严格单行且外层/输入/发送按钮无方形阴影、备忘录新增三行内容/无备注/底部按钮、自然语言输入条点外关闭并清空重开、自动填表/滚动到保存位置、对话模型失败时用户原话保留、三套 APP 图标显示与切换/升级迁移、签名升级安装。
- 用户使用真实 OpenAI 兼容模型验证“记得买牛奶进便签、有时间进备忘录、缺时间追问、取消饭局直接软删除、多候选选择、重复请求不重复写入”等实际对话；WebDAV 仍需真实账号联调。
- 用户真机复验：详情分类下拉展开方向/点外关闭/已停用当前项、选择后详情与列表同步、返回列表按钮窄屏排版，以及点过今日待办后再次点击底部备忘录、切到闹钟再返回都恢复“全部”且取消统计高亮。

上述验收由用户执行，不因文档更新而视为已通过。
