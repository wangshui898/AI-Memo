# 需求校验与追踪

> 更新日期：2026-12-26
> 基准：V4.3《AI 智能备忘录 APP — 产品需求与技术实施方案》
> 说明：本表记录需求到实现位置的映射；实际构建、真机与真实账号验收状态以 [项目状态](PROJECT_STATUS.md) 为准。

本表把 V4.3 的 P0/P1/P2 能力与当前实现逐项对应。代码开发已完成，并已按用户后续要求加入便签、统计、回收站、语音新建、三套新 APP 图标、语音气泡拖动修复与 NaviX 风格视觉优化；剩余工作为 GitHub Actions 构建和用户手动验收。

技术工具链按用户 2026-12-26 的最新指示整体升级，覆盖 V4.3 原文中的 Node 20 / JDK 21 / SDK 35 立项数值：当前为 Node.js 24 LTS、npm 12.2.3、JDK 25、Android SDK 37、Gradle 9.8.2、AGP 9.4.1、Capacitor 9.2.1、Vite 8.4.6、Vue Router 5.7.7、Pinia 4.1.1、TypeScript 6.0.3 与 Vitest 5.1.2。

助手产品规则同样按用户最新明确指示覆盖 V4.3 旧设计：只保留一个“备忘录智能体”，设置入口/页面标题为“智能体设置”，删除多智能体路由与独立提示词配置；模型只理解自然语言并返回结构化参数，APP 负责校验、追问、执行、UUID 幂等和回读。语音识别是系统输入能力，不是第二个智能体；系统先生成文字，再交给这唯一的备忘录智能体。只有内容的简单记忆进便签，有具体日期时间的内容进备忘录，唯一精确匹配的删除直接软删除，多候选先让用户选择。

| 需求章节 | 核心要求 | 实现位置 | 状态 |
| --- | --- | --- | --- |
| 1 产品定位 | 本地优先、AI 驱动、自然语言、智能分类、定时提醒 | README、`src/database`、`src/ai` | 已实现 |
| 2 技术架构 | Vue3 + TS + Vite + Capacitor + SQLite，Service 唯一写入通道 | `src/services`、`src/database` | 已实现 |
| 2.3 安全 | HTTPS、域名白名单、密钥隔离、零直连数据库 | `aiClient.ts`、`secretStore.ts`、`SecureStoragePlugin.java` | 已实现，HTTPS 与白名单待真机复核 |
| 3 页面导航 | 四入口底部导航；备忘录 / AI 助手 / 闹钟 / 便签，头像进入设置；APP 图标设置位于统计前/倒数第三，列表行直接显示当前真实图标缩略图 | `BottomNav.vue`、`TopBar.vue`、`SettingsView.vue`、`AppIconPanel.vue`、`appIcons.ts`、`NotesView.vue` | 已按用户新版改版实现，真机桌面切换待复验 |
| 3 / 6 体验细节 | 参照 NaviX 统一玻璃主题；即将提醒卡片/徽章/统计数字共用深红色令牌并按 1 秒周期呼吸；四主页统一 38px 搜索/头像/入口；Android 原生 WindowInsets 预留状态栏/挖孔区并切黑/白图标；全局关闭系统点击高亮；AI 历史/模型下拉不透明主题渐变且紧凑，各浮层点击外部关闭 | `styles/main.css`、`MemoCard.vue`、`MemoHomeView.vue`、`MainActivity.java`、`SystemUiPlugin.java`、`TopBar.vue`、`AssistantView.vue`、`NotesView.vue`、`AlarmView.vue` | 构建通过；状态栏真机、呼吸深浅与手势/浮层观感待复验 |
| 3 / 6 助手页布局与状态 | 历史三横线位于搜索栏前；移除页内“AI 助手”标题；原位置显示品牌 SVG+配置名称的模型切换，选择持久化到唯一智能体；无模型、缺 API Key、运行时模型失败用红字提示 AI 不可用并告知仍可手动添加备忘录 | `TopBar.vue`、`AssistantView.vue`、`assistant.ts`、`assistantAvailability.ts`、`ModelBrandIcon.vue` | 已实现并通过模型切换/提示测试，布局与真机视觉效果待用户确认 |
| 3 / 6 语音输入 | 语音识别不新增第二个智能体；系统识别文字后由唯一备忘录智能体整理。新建页实时显示部分转写、复用同一 JSON 协议回填可编辑表单且不自动保存；助手页回填输入框待用户确认发送。语音气泡按实际尺寸/可视视口/安全区约束，聆听中仍可全屏拖动，点按结束不会误触发拖动 | `SpeechRecognizerPlugin.java`、`speechBridge.ts`、`VoiceMemoBubble.vue`、`memoVoiceService.ts`、`voiceBubble.ts`、`AssistantView.vue`、`MemoEditorView.vue` | 已实现并通过纯函数/模拟模型测试；权限、厂商语音服务与触屏拖动待真机验收 |
| 4 备忘录与分类 | 统计、分类筛选、搜索、列表、详情、CRUD；未分类卡片下拉选分类；分类管理紧凑设置行与弹窗：名称左侧显示当前图标，点击弹出 72 个工作/学习/生活 6 列大 Emoji，首项默认文件夹，点选回填，无图标/颜色横栏；文字完成/重启、闹钟喇叭；长按排序修复 | `memoService.ts`、`categoryService.ts`、`CategoryManager.vue`、`category-manager.css`、`MemoCard.vue`、`MemoHomeView.vue`、`useLongPressReorder.ts` | 代码与构建通过；分类图标弹窗触控/滚动待真机确认 |
| 4.2 编辑 | 标题必填、分类、日期、优先级、备注，按 id 定位只改明确字段 | `memoService.ts` | 已实现 |
| 4.3 TimeParser | 模型禁止返回最终时间戳；APP 按固定 `now` 与本地时区换算，缺日期/时间、时间模糊或过去时追问，补齐后才写入 | `timeParser.ts`、`assistantProtocol.ts`、`chatService.ts`、`tests/assistant.spec.ts` | 已实现，按新协议验证 |
| 5 智能分类 | 三路加权、阈值可配、三按钮确认、持久化倒计时 | `classificationService.ts`、`ClassificationCard.vue` | 已实现；Q-003、Q-004 已解决 |
| 6 助手与对话 | 单一助手、单次非流式参数理解、固定 JSON 协议、缺参追问、取消时参考真实标题做语义匹配、时段收敛、多候选单选/全部取消、APP 真实结果回复 | `assistantProtocol.ts`、`chatService.ts`、`assistantOperationService.ts`、`AssistantView.vue` | 已按用户最新指示重构并优化取消语义 |
| 6.3 模型配置 | 模型配置页打开后自动拉取已有 Key 的完整在线目录并保留手动刷新；AI 助手以 34px 小卡片显示当前具体模型，紧凑可滚动下拉列出来自各厂商的具体模型，支持自动首次刷新/手动刷新，选择后持久化 `model_name` 与会话快照 | `modelService.ts`、`ModelManager.vue`、`assistant.ts`、`AssistantView.vue`、`ModelBrandIcon.vue`、`modelPresets.ts`、`modelIcons.ts` | 已实现，模拟目录与 ChatService 请求测试通过；真实厂商 `/models` 响应待账号验证 |
| 6.4 预设智能体 | 用户最新指示取代六智能体方案：只初始化 `builtin-general`“备忘录智能体”，设置里叫“智能体设置”，旧记录归档不参与运行；语音识别属于输入能力，不提供第二个可配置智能体 | `agentService.ts`、`SettingsView.vue`、`AssistantConfig.vue`、`speechBridge.ts` | 已实现单一智能体与职责/流程说明 |
| 7 提示词 | “模型配置”独立入口保留；“智能体设置”集中管理本地兜底提示词、远程拉取开关/HTTPS地址/代理、成功版本与失败记录、只读最终预览。固定APP协议最高优先，远程仅替换个性段；后台失败静默保留上次成功/本地/默认 | `AssistantConfig.vue`、`assistantProtocol.ts`、`promptService.ts`、`promptRemoteService.ts`、`main.ts`、`prompts/memo-agent.json` | 已实现并通过模拟响应测试；真实GitHub/代理网络待真机验证 |
| 8 原生提醒与设置 | 1:1 有效闹钟、权限/通知 ID/真实回传/重启恢复；全局默认开关、四类通知方式、1/3次响铃、1/3/5/10分钟间隔并应用到现有未来闹钟；待办卡片喇叭切换，关闭取消后续及当前通知；真实触发历史与已提醒浮层保留 | `alarmSettingsService.ts`、`reminderService.ts`、`reminderBridge.ts`、`NativeReminderPlugin.java`、`ReminderReceiver.java`、`ReminderChannels.java`、`ReminderRescheduler.java`、`AlarmSettingsPanel.vue`、`MemoCard.vue`、`AlarmView.vue` | JS服务/桥参数测试通过；Java原生三次调度、四类渠道实际声音震动与真机权限待复验 |
| 8.2 注册流程 | 先保存备忘录再注册，失败不丢事项 | `reminderService.ts`、`MemoEditorView.vue` | 已实现 |
| 9 操作日志与撤销 | 手动操作撤销日志；AI 独立 `assistant_operations` 账本、UUID 幂等、写入/删除回读、内容去重 | `operationService.ts`、`assistantOperationService.ts` | 已实现并覆盖场景测试 |
| 10 数据库 | 12 张核心表及便签/统计/助手账本/闹钟真实触发历史扩展，外键/唯一约束、版本化迁移 v1-v10 | `migrations.ts` | 已实现，v9 验证助手操作字段，v10 验证 `reminder_fires` 与历史去重 |
| 11 备份/WebDAV | JSON 备份、版本与完整性校验、PBKDF2+AES-256-GCM 加密恢复、WebDAV 基础与冲突比较 | `backupService.ts`、`webdavService.ts` | 已实现，真实账号联调由用户完成 |
| 12 CI/CD | Node24 / npm12 / JDK25 / SDK37，Gradle 9.8.2 / AGP 9.4.1 / Capacitor 9.2.1；Actions 升级到 Node24 兼容稳定版，Release 固定签名 | `.github/workflows/android-build.yml`、`.github/workflows/generate-keystore.yml`、`android/`、`package.json` | 已完成升级，前端检查通过；Android Runner 结果由用户确认 |
| 13 验收 | 基础功能、备忘录完成/喇叭、便签完成浮层、闹钟默认/方式/次数/间隔配置、卡片开关、真实历史、单助手、具体模型、远程提示词、图标、语音与构建 | `tests/` | 类型检查、13 个文件 63 个用例、Vite8 构建与 Capacitor 同步通过；原生闹钟声音/重复调度、真实模型目录、GitHub/代理、Android真机与云端结果由用户确认 |

## 校验结论

功能、视觉与单助手受控闭环代码已完成并通过本地自动化验证。尚未由当前开发会话完成的验证：

- GitHub Actions 对最新闹钟配置/卡片开关、原生三次调度、便签与模型改动的 npm12 安装、类型检查、63 个测试、Vite8 Web 构建和 Gradle9/AGP9 签名 Release 构建结果。
- 用户手动真机验收：通知、精确闹钟、开机恢复、系统语音服务/麦克风授权/实时转写、三套 APP 图标显示与切换/升级迁移、语音气泡触屏拖动与点按结束、AI 助手模型切换/红字提示/品牌图标显示、签名升级安装。
- 用户使用真实 OpenAI 兼容模型验证“记得买牛奶进便签、有时间进备忘录、缺时间追问、取消饭局直接软删除、多候选选择、重复请求不重复写入”等实际对话；WebDAV 仍需真实账号联调。

上述验收由用户执行，不因文档更新而视为已通过。
