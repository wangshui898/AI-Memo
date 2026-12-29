# AI-Memo 需求追踪

> 当前映射；需求以 [V5.0 基线](requirements/AI智能备忘录产品与开发基线v5.0.md) 为准。

| 需求域 | 已实现规则 | 主要实现 | 验证状态 |
| --- | --- | --- | --- |
| 产品/技术基线 | Vue3/TS/Vite/Pinia/Capacitor/SQLite；Android 8+；云端构建 | `package.json`、`android/`、`.github/workflows/` | typecheck/build/cap 通过；Java/Gradle 由 Runner |
| 数据模型 | v15 迁移 16 表；业务/配置/密钥隔离 | `database/migrations.ts`、`services/` | 迁移/CRUD/备份隔离自动通过 |
| 备忘录主页 | 六 smart view、分类 scope、缓存先显/后台刷新、四类历史清理、排序 | `MemoHomeView`、`MemoStore`、`memoSort.ts`、`memoService.ts` | 数据/排序/清理自动通过；真机视觉触控外部验收 |
| 备忘录卡片 | 无摘要/创建；标题下偏移；淡蓝双时间；删除右上角；底栏分类/优先级/频率胶囊/喇叭/完成；频率关闭后下拉灰显保留，非重复喇叭锁定、重复喇叭可顺延恢复；过期喇叭关闭并清旧任务后显示 body Portal 顶部轻提示 | `MemoCard.vue`、`MemoHomeView.vue`、`reminderRepeat.ts` | 类型/构建、频率/恢复/Portal 结构回归通过；真机触控与外观外部验收 |
| 备忘录新增/详情内联编辑 | 仅新增保留独立表单，旧编辑路由重定向详情；标题浅底紧凑、正文缩为13并保持2–3行；标题/正文白底蓝框内联，保存/回车落库，外部点击/返回/Esc/取消丢弃；分类/优先级下拉；计划🕒/提醒⏰等宽卡与15分钟箭头，提醒偏移红字；计划弹窗滚轮无标签、程序定位保护、仅0/15/30/45严格相等时高亮，13/26/39均不高亮 | `MemoEditorView`、`MemoDetailView`、`GlassDateTimePicker`、`localDateTimePicker.ts`、`reminderTime.ts` | 偏移/滚轮索引/程序定位守卫/严格快捷档匹配/详情结构/构建通过；真机 marquee/滚轮/顶部操作外部验收 |
| 便签 | 分类、置顶、复制、完成、恢复/批量删除、记录浮层；详情分层内联编辑主题正文、取消/保存、外部点击丢弃、分类下拉、顶部状态复制；标题很浅小范围底色且高度自适应，不覆盖正文；底部完成/返回/复制/删除四按钮；历史完成/删除只读预览，删除可恢复 | `NotesView`、`NoteDetailView`、`quickNoteService` | 服务/清理/详情结构回归通过；真机手势/浮层/预览外部验收 |
| 分类/统计 | CRUD、转移/未分类、72 Emoji、收藏、分类与统计联动 | `CategoryManager`、`CategoryNav`、`StatisticsPanel` | 服务/统计用例通过；真机外观验收 |
| 单一备忘录智能体 | 无路由、固定 JSON、时间/口语、小时/日/周/月重复创建与首次过点顺延、候选、追问、幂等、回读、安全撤回 | `assistantProtocol.ts`、`chatService.ts`、`assistantOperationService.ts`、`promptService.ts` | 单测/集成通过；真实模型语义外部验收 |
| AI 结果卡 | 回读构造 create/update/delete/duplicate/重复规则；修改立即生效，仅黄色“撤回本次修改”5秒后自动隐藏；旧confirmed只读兼容/reverted持久化 | `AssistantActionCard.vue`、`assistantCards.ts`、`assistant.ts`、`AssistantView.vue`、`assistantUndo.ts` | `assistantCards` 3用例、`assistantUndo` 2用例通过；真机视觉/撤回触控验收 |
| 手动自然语言 | 单次点按识别、表单回填、保存写“自然语言识别”历史卡 | `NaturalLanguageMemoPrompt`、`MemoEditorView` | voice/assistantCards 通过；真机 IME 验收 |
| 模型配置 | 对话/语音分 purpose；27品牌图标；无预置模型回退，填Key后在线刷新/草稿即时刷新；测试；SecureStorage；紧凑渐变玻璃卡/自绘渐变下拉/图标刷新/胶囊操作/刷新数量轻提示 | `ModelManager`、`SettingsView`、`modelService.ts`、`modelPresets.ts` | 在线目录无预置回退/草稿刷新/可用性/构建通过；真机卡片高度/下拉菜单/轻提示与真实厂商接口外部验收 |
| 语音输入 | 内存 WAV、可配置云端转写、文字先落库后智能体 | `AudioRecorderPlugin`、`speechInputService`、`speechBridge` | 请求/门控测试通过；麦克风/真实转写真机验收 |
| 提示词 | 内置硬协议优先；个性提示词；远程缓存/代理/兜底 | `assistantProtocol.ts`、`promptRemoteService.ts`、`prompts/` | 协议/远程单测通过；真实远程/模型效果外部验收 |
| 原生提醒 | AlarmManager、全屏通知、铃声前台服务、一次/三次、周期推进/切换/重排；关闭优先于过期、同步清理元数据、迟到广播丢弃；冷启动清理过期一次性残留 | 原生 reminder Java、`memo` store、`reminderService.ts`、`reminderRepeat.ts`、`AlarmView` | 关闭过期任务/周期恢复/取消后回传忽略通过；真实响铃/权限/厂商限制真机验收 |
| 闹钟页性能/样式 | 卡片先显示；单飞后台 reconcile；scheduled 不重复注册；一次/三次紫蓝渐变胶囊与同款菜单、锁定增强、已提醒置灰禁用并收起菜单、Teleport 遮罩、下拉避让 | `AlarmView`、`reminderService`、`NativeReminderPlugin` | reminder 回归/构建通过；真机速度/触控/视觉验收 |
| 闹钟设置 | 默认开关/提醒方式/一次三次/间隔/主动权限入口 | `AlarmSettingsPanel`、`alarmSettingsService` | 参数/重排测试通过；真机行为验收 |
| 备份恢复 | 配置/数据分区；本地/WebDAV；模式/目标/错误归因；加密；旧兼容；备份/初始化静态说明改标题后 SettingInfo 图标 | `backupService`、`backupAutomationService`、原生桥、`BackupCenterPanel`、`BackupPanel`、`WebdavConfigPanel`、`InitializationPanel`、`SettingInfo` | 备份测试/构建通过；说明图标弹层与 Android IO/真实 WebDAV 外部验收 |
| 初始化 | 配置/数据初始化；5秒双确认；清密钥/配置/业务；失败保护 | `InitializationPanel`、`initializationService` | 3集成用例通过；原生密钥/图标/闹钟真机验收 |
| 更新发布 | 提交正文编号更新项→连续编号Release notes/update.json.notes/更新卡；缺正文时标题编号兜底；提交标记/手动dispatch可写majorUpdate；main push自动版本化Release/update.json/Artifact | workflow、`releaseNotes.mjs`、`releaseMetadata.mjs`、`updateService.ts` | `releaseNotes` 2用例、清单字段/说明文件/发布脚本通过；Actions参数解析与自动Release外部验收 |
| App 内更新 | 默认手动；启动/回前台仅majorUpdate自动弹窗，可关闭或7天忽略；检查时加速/官方并行竞速+短超时；先验清单再下载，流式SHA最终校验；available不显示进度，点下载后才显示且无说明；后台持久化；失败重试；异步OkHttp不堵原生桥；系统安装器并关闭旧任务；新版本清旧提示 | `UpdateDialog`、`AboutPanel`、`updateStore`、`AppUpdaterPlugin`、`appUpdaterBridge`、`main.ts` | 并行竞速/回退/持久化/失败重试/升级清旧状态/普通更新静默/重大更新弹窗/忽略期通过；Java/真机下载安装与并发响应外部验收 |
| UI/手势/字号/IME/返回 | 玻璃主题、按压、拖拽、防误触、键盘贴底；五类字号85%–125%独立缩放、持久化/备份/默认、全量font-size变量化；65处文字固定高度改最小高度自适应、统计卡宽度随内容；统一共享BackButton（NaviX圆头SVG+40px圆形玻璃）；系统返回逐层/主界面双击；设置顺序与SettingInfo | `BackButton.vue`、`SettingsView`、`AppearancePanel`、`preferences.ts`、`styles/`、各视图 | 字号/全量分类/无固定高度/共享返回按钮自动通过；390×844字号与返回箭头预览通过；真机触控/IME/按键外部验收 |
| 隐私/安全 | SecureStorage、无密钥备份、HTTPS 更新、系统签名/未知来源约束 | security/native/service | 自动代码路径验证；原生/厂商行为真机验收 |

## 当前验证

- 本地：typecheck、34 文件181用例、Vite build、Cap sync。
- Runner/真机/外部账号：见 [PROJECT_STATUS](PROJECT_STATUS.md) 外部待验收。
