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
| 3 页面导航 | 四入口底部导航；备忘录 / AI 助手 / 闹钟 / 便签，头像进入设置 | `BottomNav.vue`、`TopBar.vue`、`SettingsView.vue`、`NotesView.vue` | 已按用户新版改版实现 |
| 3 / 6 体验细节 | 参照 NaviX 统一玻璃主题；全局关闭 WebView 系统方形点击高亮与触摸焦点 outline，保留组件自定义按压态和键盘焦点；消息日期时间、左侧覆盖式同背景色系毛玻璃历史浮层不改变对话位置、细长可滚动最近会话、加号新对话、对话独立滚动、四向安全区、卡片原生竖向滚动与拖拽手柄 | `styles/main.css`、`ConfirmDialog.vue`、`AssistantView.vue`、`assistant.ts`、`MemoCard.vue`、`BottomNav.vue`、`NotesView.vue`、`useLongPressReorder.ts` | 已实现，待真机复验浮层观感、点击反馈、滚动与手势 |
| 3 / 6 助手页布局与状态 | 历史三横线位于搜索栏前；移除页内“AI 助手”标题；原位置显示品牌 SVG+配置名称的模型切换，选择持久化到唯一智能体；无模型、缺 API Key、运行时模型失败用红字提示 AI 不可用并告知仍可手动添加备忘录 | `TopBar.vue`、`AssistantView.vue`、`assistant.ts`、`assistantAvailability.ts`、`ModelBrandIcon.vue` | 已实现并通过模型切换/提示测试，布局与真机视觉效果待用户确认 |
| 3 / 6 语音输入 | 语音识别不新增第二个智能体；系统识别文字后由唯一备忘录智能体整理。新建页实时显示部分转写、复用同一 JSON 协议回填可编辑表单且不自动保存；助手页回填输入框待用户确认发送。语音气泡按实际尺寸/可视视口/安全区约束，聆听中仍可全屏拖动，点按结束不会误触发拖动 | `SpeechRecognizerPlugin.java`、`speechBridge.ts`、`VoiceMemoBubble.vue`、`memoVoiceService.ts`、`voiceBubble.ts`、`AssistantView.vue`、`MemoEditorView.vue` | 已实现并通过纯函数/模拟模型测试；权限、厂商语音服务与触屏拖动待真机验收 |
| 4 备忘录 | 统计、分类筛选、搜索、列表、详情、手动 CRUD；卡片删除按钮左侧快捷完成/重新打开，完成后取消提醒并立即迁移到已完成统计/视图；已完成分类顶部原“置顶”位置显示“重启”并重新打开事项 | `memoService.ts`、`memo.ts`、`MemoCard.vue`、`MemoHomeView.vue`、`MemoEditorView.vue` | 已实现并通过store集成测试，触屏位置与完成视图按钮待真机确认 |
| 4.2 编辑 | 标题必填、分类、日期、优先级、备注，按 id 定位只改明确字段 | `memoService.ts` | 已实现 |
| 4.3 TimeParser | 模型禁止返回最终时间戳；APP 按固定 `now` 与本地时区换算，缺日期/时间、时间模糊或过去时追问，补齐后才写入 | `timeParser.ts`、`assistantProtocol.ts`、`chatService.ts`、`tests/assistant.spec.ts` | 已实现，按新协议验证 |
| 5 智能分类 | 三路加权、阈值可配、三按钮确认、持久化倒计时 | `classificationService.ts`、`ClassificationCard.vue` | 已实现；Q-003、Q-004 已解决 |
| 6 助手与对话 | 单一助手、单次非流式参数理解、固定 JSON 协议、缺参追问、取消时参考真实标题做语义匹配、时段收敛、多候选单选/全部取消、APP 真实结果回复 | `assistantProtocol.ts`、`chatService.ts`、`assistantOperationService.ts`、`AssistantView.vue` | 已按用户最新指示重构并优化取消语义 |
| 6.3 模型管理 | 设置入口/页面标题为“模型配置”；多模型、连接测试、参数优先级、默认模型、启停、删除清理密钥；添加/编辑使用用户提供的 27 个品牌 SVG，网格选图标并支持手动模型/接入点 ID 与兼容地址 | `modelService.ts`、`ModelManager.vue`、`ModelBrandIcon.vue`、`modelPresets.ts`、`modelIcons.ts`、`src/assets/model-icons/` | 已实现；共享接口的不同品牌按名称优先映射，非聊天品牌明确要求自有兼容网关 |
| 6.4 预设智能体 | 用户最新指示取代六智能体方案：只初始化 `builtin-general`“备忘录智能体”，设置里叫“智能体设置”，旧记录归档不参与运行；语音识别属于输入能力，不提供第二个可配置智能体 | `agentService.ts`、`SettingsView.vue`、`AssistantConfig.vue`、`speechBridge.ts` | 已实现单一智能体与职责/流程说明 |
| 7 提示词 | “模型配置”独立入口保留；“智能体设置”集中管理本地兜底提示词、远程拉取开关/HTTPS地址/代理、成功版本与失败记录、只读最终预览。固定APP协议最高优先，远程仅替换个性段；后台失败静默保留上次成功/本地/默认 | `AssistantConfig.vue`、`assistantProtocol.ts`、`promptService.ts`、`promptRemoteService.ts`、`main.ts`、`prompts/memo-agent.json` | 已实现并通过模拟响应测试；真实GitHub/代理网络待真机验证 |
| 8 原生提醒 | 1:1 提醒；通知/精确闹钟严格校验与分项授权；通知 ID 回写、触发回传、旧提醒补建/失败重试、重复推进、重启恢复；定时备忘录默认提醒 | `reminderService.ts`、`reminderBridge.ts`、`NativeReminderPlugin.java`、`ReminderReceiver.java`、`ReminderRescheduler.java`、`AlarmView.vue`、`MemoEditorView.vue` | 已修复并覆盖自动测试，真机授权/触发待复验 |
| 8.2 注册流程 | 先保存备忘录再注册，失败不丢事项 | `reminderService.ts`、`MemoEditorView.vue` | 已实现 |
| 9 操作日志与撤销 | 手动操作撤销日志；AI 独立 `assistant_operations` 账本、UUID 幂等、写入/删除回读、内容去重 | `operationService.ts`、`assistantOperationService.ts` | 已实现并覆盖场景测试 |
| 10 数据库 | 12 张核心表及便签/统计/助手账本扩展，外键/唯一约束、版本化迁移 v1-v9 | `migrations.ts` | 已实现，v9 验证软删除与助手操作字段 |
| 11 备份/WebDAV | JSON 备份、版本与完整性校验、PBKDF2+AES-256-GCM 加密恢复、WebDAV 基础与冲突比较 | `backupService.ts`、`webdavService.ts` | 已实现，真实账号联调由用户完成 |
| 12 CI/CD | Node24 / npm12 / JDK25 / SDK37，Gradle 9.8.2 / AGP 9.4.1 / Capacitor 9.2.1；Actions 升级到 Node24 兼容稳定版，Release 固定签名 | `.github/workflows/android-build.yml`、`.github/workflows/generate-keystore.yml`、`android/`、`package.json` | 已完成升级，前端检查通过；Android Runner 结果由用户确认 |
| 13 验收 | 基础功能、卡片快捷完成、紧凑便签卡片与归档返回、分类确认、单助手语义取消/批量选择、历史毛玻璃浮层、远程提示词、闹钟全链路、APP/品牌图标资源、气泡几何、语音整理、模型切换与不可用提示、构建 | `tests/` | 类型检查、13 个文件 58 个用例、Vite8 构建与 Capacitor 同步通过；真实模型、GitHub/代理、Android 真机与云端结果由用户确认 |

## 校验结论

功能、视觉与单助手受控闭环代码已完成并通过本地自动化验证。尚未由当前开发会话完成的验证：

- GitHub Actions 对最新卡片快捷完成、远程提示词、历史抽屉、点击高亮、模型图标/切换、APP 图标、语音与气泡拖动改动的 npm12 安装、类型检查、58 个测试、Vite8 Web 构建和 Gradle9/AGP9 签名 Release 构建结果。
- 用户手动真机验收：通知、精确闹钟、开机恢复、系统语音服务/麦克风授权/实时转写、三套 APP 图标显示与切换/升级迁移、语音气泡触屏拖动与点按结束、AI 助手模型切换/红字提示/品牌图标显示、签名升级安装。
- 用户使用真实 OpenAI 兼容模型验证“记得买牛奶进便签、有时间进备忘录、缺时间追问、取消饭局直接软删除、多候选选择、重复请求不重复写入”等实际对话；WebDAV 仍需真实账号联调。

上述验收由用户执行，不因文档更新而视为已通过。
