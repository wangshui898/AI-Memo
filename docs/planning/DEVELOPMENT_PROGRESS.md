# AI 智能备忘录 APP — 开发进度追踪

> 更新日期：2026-12-26
> 产品需求以 V4.3 为权威；阶段编号沿用 Q-001 已确认的原始进度表口径。
> 状态说明：`[ ]` 未完成、`[/]` 进行中、`[x]` 已完成、`[!]` 阻塞。实现项标记为 `[x]` 表示代码与文档已落地，不等同于真机、真实账号或云端构建已经验收。

整体进度：P0/P1 功能与 P2 非真机项已完成实现；2026-12-26 完成 NaviX 风格优化、框架/Android/Actions 升级、单助手受控闭环、APP 内置标准时间输出与中文口语归一化协议、提前/延后/相对当前时间提醒、显式提前提醒原话兜底、备注移除、自然语言修改与意图还原、系统闹钟与原生铃声、毛玻璃表单、便签分类与已完成/已删除记录恢复、便签详情、动态拖动/四点即时拖动、便签复制与独立删除按钮、分类联动统计、原生闹钟、配置/数据分区备份、重置与初始化、闹钟进页性能优化、备忘录静默刷新与展示排序、GitHub Release 发布与 APP 内自更新、本地下载目录导出和原生 WebDAV 列表选择恢复等能力。最新本地类型检查、27 个测试文件 147 个用例、Web 构建和 Capacitor 同步通过，等待本次提交推送后的 GitHub Actions Android 结果与用户真实模型/真机验收。

## 阶段一：工程骨架、数据库地基与 CI/CD

- [x] 初始化并升级到 Vue 3.5.48 + TypeScript 6.0.3 + Vite 8.4.6 + Vue Router 5.7.7 + Pinia 4.1.1；Capacitor core/android/cli 锁定 9.2.1
- [x] 搭建目录结构、Pinia 状态、Vue Router 底部导航框架
- [x] 设计 SQLite 核心表与版本化迁移机制；后续迁移已演进到 v11（模型 `purpose`）
- [x] 封装 Repository 与 Service 唯一数据写入通道接口契约
- [x] 落地 GitHub Actions 签名 Release APK 与密钥生成工作流，并升级到 Node24 兼容的 checkout v7 / setup-node v7 / setup-java v6 / setup-gradle v6 / upload-artifact v7
- [x] 云端与 Android 基线升级：Node 24 LTS、npm 12.2.3、JDK 25、Gradle 9.8.2、AGP 9.4.1、SDK 37、minSdk 26；前端完成全新 npm ci、类型检查、Vite8 构建
- [ ] GitHub Runner 对最新提交的构建结果与 APK 下载由用户确认

## 阶段二：备忘录与分类基础业务（P0）

- [x] 备忘录首页全局统计、智能筛选、已过期与回收站视图
- [x] 分类横向导航、未分类筛选、持久化选中状态与可配置显示顺序
- [x] 备忘录列表、详情、手动新增/编辑/删除/恢复/完成/重开
- [x] 标题、正文、分类名称搜索；置顶、优先排序与长按拖拽排序
- [x] 备忘录卡片删除按钮左侧为文字“完成/重启”胶囊：完成后取消提醒、从待办移出并进入已完成统计/视图；已完成分类中顶部原“置顶”位置也为“重启”，两处文字按钮均可重新打开并回到待办，且不触发详情跳转或长按排序
- [x] 待办备忘录完成/删除之间新增喇叭：已注册显示声波、关闭/失败显示斜线；点击开启需未来计划时间并调用原生 schedule，关闭调用 cancel 且从有效闹钟主列表隐藏；完成与回收站卡片不显示喇叭
- [x] 未分类备忘录卡片支持“未分类”按钮下拉选择启用分类，保存走 `updateMemo` 并防冒泡；长按排序修复 pointer capture 时机与固定落点坐标，卡片拖动不缩小，跨卡片移动/松手可正常完成排序
- [x] 备忘录详情页分类改为下拉：触发按钮显示当前图标/名称或未分类，展开列出未分类、启用分类并保留已停用当前项，当前项高亮勾选，点外关闭/菜单滚动；选择后调用 `updateMemo` 立即保存并替换本地详情快照，保存中/失败有状态提示
- [x] 详情操作区新增明确“返回列表”按钮，与标题栏返回箭头并存；四按钮紧凑网格适配窄屏。主页统计筛选改为临时视图：默认 `pending` 标题显示“全部”，`resetSmartFilter` 在主页挂载和每次点击底部“备忘录”时恢复全部待办并刷新列表，点过今日待办或去闹钟再回来不会保留旧统计高亮
- [x] 便签记录流：38px 紧凑搜索栏前的便签图标入口、右下角统一悬浮加号、卡片标题行更新时间；普通便签为文字置顶+文字完成+删除图标。点击左上角便签图标打开不透明渐变“便签记录”浮层，以细长行分为“已完成/已删除”并支持顶部横向分类筛选；已完成显示绿色“重启”+删除，已删除显示“恢复”，支持面板外点击、关闭、返回键退出；后续分类归属与状态保留以“便签分类与记录”条目为准
- [x] 分类管理（增删改、排序、图标颜色、关键词、启用状态、删除时转移或转为未分类）
- [x] 分类管理界面重做：与模型配置一致的紧凑设置行、独立轻量动作区、2×2 操作布局与统一毛玻璃弹窗
- [x] 分类弹窗聚焦操作：名称左侧当前图标，点击弹出 72 个预设 Emoji；右上角关闭旁新增“＋”，展开输入条可输入/粘贴一个 emoji 加入收藏。使用 `Intl.Segmenter` 校验单字素（变体/国旗/肤色/ZWJ），拒绝文字与多emoji、去重预设/已收藏、上限36个；收藏写入 SQLite `app_settings.category.custom_icons.v1`，新增 prepend 最前并带右上角删除角标，删除只移出收藏并保序；若当前表单选中被删项回退📁，已保存分类 icon 不改写
- [x] 即将提醒分级视觉：深红主题令牌/统计数字/徽章同色保持；`memoTimeUrgency` 每秒计算：>2h normal；≤2h 且 >1h `two-hour` 2秒呼吸；≤1h 且 >30m `one-hour` 1秒呼吸；≤30m `imminent` 深红常亮（内部叠层42%无常驻动画）；到点当分钟 `due` 常亮；满60秒 overdue。列表/统计 upcoming 2小时窗口不变
- [x] 备忘录时间实时化：响应式时钟每秒驱动；原 `memoTimeState` upcoming/due/overdue 兼容；跨2小时与宽限分钟边界自动刷新列表/统计，1秒/常亮阶段由实时 urgency 样式自动切换无需切页
- [x] 已过期/已完成“一键清空”：列表标题行红色危险胶囊，仅在对应统计数量大于0时显示；`MemoStore.clearMemosInView(view)` 按当前分类筛选取整个 smart view 记录，不跟随搜索词；`softDeleteMemos` 逐条软删除并尽力取消原生提醒。最新分类联动后，确认数量、清空范围和刷新后的统计均为当前分类，不再跨分类
- [x] 已删除“批量处理”：标题行切换为“全选/取消全选”、带计数“删除（N）”、“完成”；`MemoCard` 选择态显示勾选框，点卡片只切换选中且不跳详情，隐藏恢复/置顶/分类下拉/完成/喇叭/删除/拖动手柄，页面禁用批量态拖拽。确认后 `purgeDeletedMemos` 仅永久删除 `deleted_at IS NOT NULL` 记录，先尽力取消残留原生提醒，再由外键级联清理 reminder/分类建议，保留真实触发历史与操作日志；正常记录和未知 ID 不受影响

## 阶段三：单一备忘录智能体与受控语言协议（P0，按最新用户指示重构）

- [x] `OpenAiCompatibleClient`：普通/参数理解使用单次非流式请求；兼容推理模型空正文、超时/停止信号；连接探测不再限制为 8 token
- [x] `assistantProtocol`：模型只返回固定 JSON（create / delete / query / chat / cancel_pending），严格校验动作与字段，拒绝模型直接输出时间戳
- [x] 移除 `AgentRouter`、`AgentRuntime`、旧 `PromptManager`、ToolRegistry/ToolExecutor/toolDefinitions 与多轮工具循环
- [x] `TimeParser`：使用传入的 `now` 与本地时区；缺时间、模糊时间、过去时间先追问，只有具体时间才写备忘录
- [x] APP 内置固定协议时间输出硬契约（不依赖远程）：`date_expr` 仅 `today/tomorrow/yesterday/YYYY-MM-DD/null`，`time_expr` 仅24小时制 `HH:mm/null`，禁止中文日期时刻进入结构字段；中文数字→阿拉伯数字，只给时刻默认今天，未说上下午按运行时当前本地时间取今天最近合理未来时刻（08:30“10点开会”→today10:00；15:00“5点接孩子”→today17:00），今晚八点→today20:00，明早7点→tomorrow07:00；已过去仍输出today+HH:mm交APP追问，不擅自tomorrow。五组标准JSON示例写入 system prompt
- [x] 中文日常口语习惯纳入固定协议：儿化日期（今儿/明儿/昨晚）、中文钟点（两点/十一点）、半/一刻/三刻/差十分、相对时长（十分钟/半小时/一个半小时/两个小时后）换算并处理跨午夜、模糊时间（一会儿/待会/晚点/改天/月底/有空）不编造；语气词/礼貌词/提醒前缀剥离并压缩成动宾标题；地点金额详情入content；记忆类无时间入便签；改口覆盖pending字段；口语取消（去不了了/饭局黄了/算了不去了）与关闭提醒区分；老时间/照昨天无上下文不猜。六组口语关键字段映射示例写入固定协议
- [x] 提醒提前/延后/相对时间：协议新增 `remind_before_minutes`、`remind_after_minutes`、`remind_in_minutes`（0～10080整数或null，互斥）。迁移v12给memo增加提前/延后两列默认0；`reminderTriggerAt`统一计算触发时间，贯通AI创建修改、卡片喇叭、手动编辑、恢复/重启、失败reconcile及撤回快照。截图场景10:30事项提前20→10:10原生提醒、正文不再含提醒说明；10:00事项延后50→10:50提醒；无明确钟点的“50分钟后提醒我”→now+50同时作为计划与提醒
- [x] 显式提前提醒原话兜底与备注收口：真机模型会把“提前20分钟提醒我”漏进旧 `remarks` 且不填 before；协议 JSON、`AssistantPlan`、`clear_fields`、`MemoVoiceDraft`、手动表单、详情展示全部移除备注通道，旧模型字段被解析器忽略、新 AI 写库不再传备注，底层列仅兼容旧数据/撤回。`applyExplicitAdvanceReminder` 在模型后按原话识别“提前/提早/早点/早 N 分钟+提醒语义”，支持中文/阿拉伯数字、半/一刻/一个半/小时/分钟/天；纠正漏填或误填 before，用0覆盖冲突的 after/in，剥离泄漏至 title/content 的从句，纯“提前20分钟出发”不触发。ChatService 创建/更新与手动自然语言共用，后者草稿携带偏移并保存后按触发时间注册；截图场景回复含提前20分钟与10:10，并由纯函数、集成及语音草稿用例覆盖。
- [x] AI 自然语言修改：固定协议 `update` 字段 title/content/category_name/date_expr/time_expr/priority/status/reminder_action/clear_fields。APP 复用语义候选 `resolveCandidates(kind=memo, includeCompleted)` 按主要事项模糊匹配：唯一修改、多条列序号并持久化，下一轮合并 updateArgs 后应用；可修改标题/内容/分类（含未分类）/计划时间/优先级/完成重启/单提醒开关；只改日期保留原时刻、只改时刻保留原日期；未来校验，修改后逐字段回读并同步提醒（改时重排、完成/关闭取消、明确开启重排、标题内容更新刷新原生通知）
- [x] 修改前后快照与模型意图还原：`assistant_operations.payload` 保存 before/reminderBefore/updatePatch；成功回复保留真实摘要作为文字回退；后续“AI 操作结果卡片”已用黄色修改卡底部的绿色“确认”与黄色“撤销”双按钮取代早期单按钮。固定协议要求每次模型返回 `revert_previous:boolean`，由模型分析整句语义（撤回本次修改/撤销刚才的修改/恢复修改前/这次修改不符合预期/刚才那个不对/弄错/改回来均可true；“不是明天是后天”是新修正false），APP 只读取该值调用 `revertLatestUpdate`，无关键词硬匹配。还原仅恢复本次 AI 改过字段及提醒、不覆盖之后手动修改的无关字段；重复返回已还原不误撤更早操作。模型兼容 action revert_update，但以布尔值为主
- [x] `AssistantOperationService`：APP 生成操作 UUID、待补充上下文、真实候选解析、写后回读、同 UUID 幂等、语义去重与 APP 真实结果回复
- [x] 模型格式异常最多重试一次且发生在写入前；模型虚假成功文本被拦截，业务失败不会显示成已添加/已删除
- [x] Secure Storage 密钥隔离：API Key、WebDAV 密码不进入 Pinia 持久化、普通备份或日志

## 阶段四：模型管理与统一“智能体设置”（按最新用户指示重构）

- [x] “模型配置”：增删改、连接测试、设默认/启停、在线刷新与参数“跟随模型”；添加/编辑使用 27 个用户提供 SVG 的品牌图标网格，已知厂商预填兼容地址与模型，其余品牌可填写当前可用的模型/接入点 ID 和兼容地址
- [x] “模型配置”拆分为“对话模型 / 语音识别模型”两页签：新增 v11 `ai_models.purpose` 并让旧模型默认归为 `chat`，两类独立默认/启停，互不抢占。缺少对话模型时红字说明 AI 对话与语音文字整理不可用、仍可手动记录；缺少语音模型时说明语音输入不可用、仍可用键盘
- [x] 语音识别模型预置 OpenAI、硅基流动、智谱 GLM-ASR、Z.ai GLM-ASR、Groq 与自定义 Whisper 兼容接口；官方支持的厂商只需 API Key，并注明厂商协议差异（智谱单段上限 30 秒、SiliconFlow 不传可选语言字段）。语音输入设置持久化单次最长 30/60/120 秒与中文/英文/自动识别；语音模型不进入智能体绑定、提示词或 AI 助手模型下拉
- [x] 具体模型选择：AI 助手入口 30px 高/最大宽240px，下拉展开具体 flash/pro/chat 模型，约248px宽/最大190px高、行高约30px 的不透明渐变迷你菜单；首次打开自动刷新一次并带22px刷新图标，选择后更新 `ai_models.model_name` 并持久化到唯一智能体
- [x] 模型配置页自动刷新已有 Key 的在线目录并保留手动刷新；目录请求 10 秒超时，不修改聊天绑定，不阻塞或影响当前对话
- [x] 四主页紧凑顶栏：搜索框/头像均38px、顶部14px 间距；备忘录搜索框直接从左侧开始，不设前导占位；AI历史/闹钟/便签记录入口均38×38、图标18px
- [x] 只初始化一个 `builtin-general`“备忘录智能体”；旧智能体、自定义智能体、提示词和会话数据归档保留用于备份兼容
- [x] 设置移除独立“智能体配置”“提示词配置”和路由统计；入口与页面标题统一为“智能体设置”，详情卡片为“备忘录智能体”，只说明职责与简要工作流程，并配置模型、唯一可编辑的智能体提示词和高级参数
- [x] 提示词只包含 APP 固定协议 + 可编辑个性设定 + 运行时时间/分类/待补充上下文；配置预览与真实请求同一来源
- [x] 远程提示词：智能体设置可启用 GitHub Raw/HTTPS 文件与可选代理；冷启动/回前台后台拉取，版本/文件时间/拉取时间/失败原因写入 `app_settings` 并随备份迁移；固定协议优先，兜底为最近成功远程版本 → 本地自定义 → 内置默认，失败不弹窗不阻断
- [x] 仓库提供 `prompts/memo-agent.json` 可直接在 GitHub 修改提示词；支持 JSON/Markdown、`{url}` 代理模板、20,000 字符上限、10 秒超时和 15 秒前台去重
- [x] 对话只进行一次模型参数理解；纯内容无时间进便签、有时间进备忘录、取消精确匹配直接软删除、多候选持久化选择
- [x] 取消/查询时把真实事项标题和时间交给模型做语义匹配；支持同义检索词、上午/下午/晚上时段收敛，以及候选“都取消”一次批量删除
- [x] 对话页视口内弹性布局与真实状态提示：不再依赖二次模型生成成功回复，消息独立滚动、底部输入栏不遮挡内容
- [x] AI 消息上方显示本地日期时间；搜索栏前环形历史图标展开完全不透明的主题渐变浮层，主对话宽度/位置不变，细长最近会话行支持独立纵向滚动与切回旧会话；加号“新对话”保留历史并开始空白会话
- [x] AI 助手页把历史入口移到搜索栏前并去掉页内“AI 助手”标题；原标题位置显示品牌图标+名称的模型切换，选择后持久化到唯一智能体绑定并用于后续请求
- [x] AI 助手输入条只保留一行：前置圆形语音图标、中间单行 `<input type=text>`、末尾“发送/停止”；移除键盘/语音模式切换、`voice-pad` 和可变高 `textarea`。用户可直接用键盘输入并回车/发送，不再先切换模式。对话模型缺失的红色提示仍独立存在，不影响语音按需提示
- [x] 语音图标始终显示但受配置门控：语音模型可用时点击开始录音，录音中图标变停止方块并脉冲，输入框临时显示“正在准备录音/正在录音，点按麦克风结束/正在识别”；未配置/无 Key/停用时初始不展示任何语音警告，只有用户点击图标才用 `showSpeechNotice` 在输入条上方浮出临时 toast（约 4.5 秒/开始输入即收起），不调用原生录音，输入条高度不变，用户仍可直接键盘发送
- [x] 排查并移除聊天框残留方形阴影的真实来源：旧版只清除了 textarea，外层 `.wechat-composer` 的 `--glass-shadow-float` 与 `.send-button` 的矩形投影仍在。现外层、语音按钮、单行输入与发送按钮全部 `box-shadow:none`，外层另 `filter:none`，同时移除 input 原生外观、背景图、焦点 outline 与阴影，仅聚焦外层圆角边框换色
- [x] 对话持久化顺序：用户发送/语音转出的文字先显示并写入 `ai_conversations/ai_messages`，再调用备忘录智能体；成功后追加且只追加一条助手回复。模型网络/配置失败时保留用户原话与历史，去掉空助手占位并显示红色原因；语音识别失败不创建空消息
- [x] 原生提醒开关、重复提醒、批量修改、自然语言更新/完成不在本次受控闭环；重复提醒明确不写入，取消提醒不误删，手动界面能力保留

## 阶段五：AI 自动分类确认与撤销机制（P0）

- [x] 三路加权置信度融合；权重与阈值存于 `app_settings`
- [x] 分类确认卡片固定顺序“接受 → 修改 → 调整分类”
- [x] 基于 `category_suggestions.expires_at` 的持久化倒计时
- [x] 操作日志与撤销窗口：最近一次或同批次操作在窗口内原子回滚

## 阶段六：Android 原生提醒与系统扩展（P0 / P1）

- [x] Capacitor 本地通知与精确闹钟严格注册：通知/精确闹钟分项检测与授权，缺少权限明确失败并保留备忘记录，成功写回通知 ID，不使用 JS 定时器或不精确闹钟冒充
- [x] Kotlin 原生 `BOOT_COMPLETED`、时间/时区变化广播恢复接收器
- [x] 闹钟管理页、分项权限入口、电池优化可选建议、旧定时备忘录补建/失败重试、触发状态回传、重复提醒推进与重启恢复
- [x] 闹钟跟随备忘录：主列表排除已删除与已触发提醒，恢复未来备忘录后重新注册显示；迁移 v10 `reminder_fires` 只记录原生真实触发，一次性/重复触发均可回看，搜索栏前闹钟图标打开与 AI 历史一致的毛玻璃“已提醒”浮层
- [x] “闹钟设置”：默认开启/关闭、响铃并震动/仅响铃/仅震动/静音、响 1 次或连续 3 次、1/3/5/10 分钟间隔；保存后重新应用到现有未来有效闹钟；Android 原生 AlarmManager 负责后续两次并在最终一次回传触发历史，取消同时移除后续任务和当前通知
- [x] Android 状态栏隔离：原生内容根按 statusBars/displayCutout 设置顶部 padding，浅/深主题使用 `#EEF4FF`/`#0F172A` 并切换黑/白系统栏图标；原生 inset 生效后 CSS `--safe-top` 归零防止双留白
- [x] 手动/AI 定时备忘录自动注册一次性提醒，删除/完成取消，恢复/重开重新注册；注册失败保留备忘录并提示
- [x] 云端语音输入（仅 AI 助手）：原生 `AudioRecorderPlugin` 申请麦克风权限并用 `AudioRecord` 采集 16kHz/单声道/PCM16，在内存封装临时 WAV，不创建音频文件；达到原生或 JS 最长时长自动停止，权限/设备/读取错误、手动停止、卸载均释放资源。`SpeechInputService` 以 multipart `/audio/transcriptions` 调用默认启用的 `speech` 模型，使用安全存储 Key，15–180 秒超时并给出可操作错误；结束后清零并释放音频引用。未配置模型或无 Key 时服务明确返回全局禁用原因；界面保留前置语音图标，但只有点击才显示临时不可用说明，不调用原生录音
- [x] AI 助手语音交互改为点按录音/点按结束→显示“正在识别…”→识别文字直接作为普通用户消息进入气泡与会话历史→同一个备忘录智能体处理；不再回填输入框让用户二次发送
- [x] 手动新增页移除语音气泡、录音入口和 `SwipeToSave`；底部固定为“取消 / 保存”，保存始终是可直接点击按钮。内容框改为三行高、不再显示备注栏（数据库旧备注值保存时保留），收紧间距让新增/编辑尽量一屏显示；原有标题、返回、分类、优先级、时间、重复提醒不变
- [x] 手动新增页标题右侧新增方形微信式双气泡按钮，下方标注“识别自然语言”。点击弹出底部单行横向输入条，尾部是 AI 星芒识别图标，只接收输入法文字、不录音；输入条打开时 z41 全屏透明关闭层覆盖其余页面，点击输入框外任意位置/取消/再次点识别入口只关闭并 `text=''` 清空未提交文字，不穿透触发底层按钮，重新打开为空。点星芒提交后由同一 `MemoVoiceExtractionService` 回填标题/内容/分类/优先级/时间/提醒，随后 `scrollIntoView` 自动滚动到“取消 / 保存”。保存后仍写输入文字与整理摘要历史；未保存不产生无效会话

## 阶段七：数据备份、体验打磨与验收（P1 / P2）

- [x] 分区备份：`aimemo-config` 仅含偏好存储/头像/玻璃/导航/APP图标/白名单设置，`aimemo-data` 仅含备忘录/便签/分类/提醒/历史等业务表；各自 SHA-256，支持可选 PBKDF2+AES-256-GCM、错误 scope 拦截、旧全量备份兼容；数据恢复取消旧原生闹钟并重排恢复项
- [x] 统一备份中心：设置列表合并为一个“备份与恢复”；第一阶段配置`backup.local_directory`（默认AI-Memo，1～6级Downloads普通子目录，规范化、拒绝越界/非法字符、恢复默认）和WebDAV，第二阶段用双页签选择配置/数据备份恢复。`LocalBackupPlugin`按配置目录写入公共`Download/<目录>/`（旧系统应用Documents），导出显示路径/文件名；WebDAV保存后即时更新可用状态，配置恢复同步刷新本地目录/WebDAV/偏好
- [x] WebDAV 原生重构（参考NaviX）：OkHttp `WebDavPlugin` 支持UTF8 Basic Auth、PROPFIND Depth0/1、MKCOL、PUT/GET/DELETE/MOVE；多命名空间列表XML解析；旧明文密码迁入SecureStorage并脱敏元数据；配置/数据面板各自上传显示实际文件名，恢复先拉取同scope备份列表，从底部弹层选择具体文件后确认恢复
- [x] 外观主题、导航与分类自定义、首次引导、头像、三套动态图标及统计权限面板；APP 图标入口位于设置倒数第三/统计前，列表行显示当前图标缩略图，图标页三张真实图标注“思维清单（默认）/ 蓝色备忘 / 霓虹日程”。默认 `brain` 统一到 Manifest 启用别名/Application、JS 默认/回退、原生 setIcon fallback/迁移；`iconBridge.syncNative` 启动同步，未选择过的旧用户迁移为思维清单，明确选过其他图标者保留
- [x] 根 README 改为常规项目首页：项目图标/简介/功能表/下载安装/首次配置/使用示例/修改撤回/隐私/开发命令/文档入口；内部阶段细节保留 docs，README 本地链接检查通过
- [x] 历史记录清理：AI 助手历史每条会话右侧加独立删除图标、右下角加“清空记录”；`DefaultConversationService.remove/clear` 在事务内删除会话、级联消息及关联 `assistant_operations`，未关联操作的独立账本和已创建业务数据保留，流式回复期间禁用。闹钟“已提醒”每条后加删除图标、右下角加“清空记录”；`removeTriggeredHistory/clearTriggeredHistory` 只写 `reminder_fires`，不触碰 memo/reminder/重复计划。便签“已完成”已有卡片删除图标，不重复添加单条删除，只加右下角“清空记录”；`removeArchived` 仅软删除已完成且未删除便签，普通便签保留。新增共享 `HistoryDeleteButton`、`HistoryClearButton` 统一外观、危险色、禁用和确认交互
- [x] 毛玻璃新增页与便签详情：备忘录新增/编辑分为标题正文、分类优先级、时间提醒三张毛玻璃分区卡，玻璃选择/输入与胶囊按钮；便签普通/已完成列表点击进入独立 `/notes/:id`，支持完整正文、编辑保存、完成/重启、删除/返回。全局输入focus/visualViewport 隐藏底栏；按钮/设置/卡片统一 `.965` 按压与亮度反馈。
- [x] 输入法贴底与新增弹层统一：`html.keyboard-open` 时 `--safe-bottom/--nav-clearance/--fab-bottom` 同步收缩，去掉底栏隐藏后残留的约100px空白；新建便签改为与备忘录新增一致的图标标题、说明、字段分区、玻璃输入和取消/保存按钮。全局新增/编辑/图标/删除确认/备份选择弹层使用98.5%不透明蓝紫青主题渐变与24px圆角；分类/模型配置按钮、厂商选择卡统一玻璃、圆角和蓝灰主次层级。
- [x] 详情改时间与全自绘选择器：详情计划时间嵌入 `GlassDateTimePicker`，选择后更新数据库并同步已有提醒（未来重排/清除或过点取消、未开启不自动开）；`MemoEditorView` 的分类/优先级替换为 `GlassOptionPicker`，时间替换为自绘月历（周一首6周、相邻月、今天/明天/后天）+小时/分钟步进+快捷分钟，完全移除新增/编辑页原生 select/datetime 弹窗。`localDateTimePicker.ts` 提供无UTC本地时间解析格式化。
- [x] 手势与统计大改：`useLongPressReorder` 主体0.6秒进入drag-ready并setPointerCapture；新增非被动原生touchmove，仅长按成立后preventDefault，修复Android WebView把移动判成滚动并pointercancel导致主体拖动失效；移动实时让位并乐观重排。四点手柄后续已从按下立即拖改为180ms短按确认，避免起手滚动误触。（该条中的2秒复制手势后续已移除：复制改由卡片右侧按钮直接执行，后续左滑也已移除并恢复独立删除图标；长按仅用于拖动。）统计6张紧凑横向卡与分类scope联动。
- [x] 原生闹钟再修复：精确闹钟用系统 `setAlarmClock`；通知权限不再拒绝落库；v4静音高优先级全屏通知配合 `ReminderRingService` mediaPlayback前台服务，用 `USAGE_ALARM` 播放系统默认闹钟铃声并震动15秒；取消/关闭/全屏页关闭停止服务；Manifest加入FGS权限与服务声明。
- [x] 单卡响铃次数与状态：v13 reminder.ring_count可空（NULL跟随全局，1/3单卡固定）；`setRingCount`对未来scheduled即时重排原生，到点待确认/已关闭/已提醒只保存偏好；普通reschedule/reconcile/reconfigureScheduled保留显式值。不再设“已过期”：待提醒蓝→原生真实回传→已提醒红；人为关闭黑；到点但尚未回传仅琥珀“待确认”（连续三次间隔中同样不误报）；failed未注册。左上角“闹钟记录”按已提醒/已关闭/待确认/未注册分组，2.5秒轮询使待确认在回传后自动转已提醒。
- [x] AI 操作结果卡片：保持智能体协议/提示词/执行逻辑不变，仅在APP写入并回读校验成功后构造AssistantActionCard。新增绿色、修改黄色、删除红色、重复添加中性“已存在”；卡片显示实际标题、可选正文、操作/计划/提醒时间与修改项，批量删除按条展示并可提示部分失败。AssistantActionCard.vue替换写操作文字气泡，普通问答/追问/失败/旧消息保持原样。黄色修改卡底部提供绿色“确认”和黄色“撤销”：确认只将原消息metadata.feedback持久化为confirmed，不写业务数据不调模型；撤销沿用revertLatestUpdate，成功后原卡变reverted并持久化，自然语言撤回同样更新；仅最近一次待处理修改卡显示按钮。迁移v15给ai_messages增加可空metadata，不进入模型上下文；数据备份db_version更新为15。
- [x] 自然语言识别保存复用操作结果卡片：`MemoEditorView` 在手动新增页保存并注册提醒后，从回读的 `Memo` 和 `reminder.findByMemoId` 取真实标题、内容、计划时间、偏移及提醒状态，调用与 AI 对话创建相同的 `buildMemoCreatedActionCard` 生成绿色新增卡；创建 `自然语言识别：<标题>` 会话，用户消息保存识别原话，助手消息写入卡片 metadata 并保留纯文本回退，内存 store 同步更新可直接在 AI 助手看到，历史重开由现有解析器恢复卡片。验证沿用现有 23 文件 132 用例，完整检查待本轮全量命令结果。
- [x] 自然语言一次识别与便签批量管理：识别按钮pointerdown直接submit并blur，一次点击收键盘并识别；便签记录抽屉与闹钟同宽min(76vw,320px)，数量紧跟分组名，已完成右侧清空已完成、已删除右侧批量操作；批量态支持全选、勾选、删除（N）、完成，purgeDeleted仅永久删除选中的软删除便签，普通/未选中/不存在ID不受影响。
- [x] 便签分类与记录：迁移v14为`quick_notes`增加可空`category_id`外键（删除分类`SET NULL`）及索引，旧便签保持未分类；`create/update`支持分类，`CategoryService.remove`同步转移或置空便签。便签左上角入口改为便签图标，点开“便签记录”浮层，以不透明渐变毛玻璃和紧凑细长行展示“已完成/已删除”，顶部横向分类筛选（全部/各分类/未分类）并响应搜索；已完成可点击进详情、重启回普通列表或软删除，已删除恢复清除`deleted_at`并保留`archived_at`，所以普通便签回普通列表、已完成便签回已完成；清空已完成只移入已删除仍可逐条恢复。新建弹层与详情编辑新增`GlassOptionPicker`分类选择，卡片正文行/详情徽章显示分类；数据备份元数据db_version更新为14，旧备份缺少列时恢复为未分类。
- [x] 2026-12-26 视觉优化：NaviX 风格毛玻璃、紧凑删除确认、统一底部安全区与深色细节
- [x] 2026-12-26 真机问题修复：Capacitor 9 顶部/左右安全区、卡片主体 `pan-y` 原生竖向滚动与独立排序手柄、AI 对话切页恢复最后一条
- [x] 便签工具栏按右手操作调整：左侧归档图标+归档，右侧加号+新建便签
- [x] 语音边界确认：语音识别是独立输入服务而非可配置智能体；音频经云端转成文字后只由唯一“备忘录智能体”理解业务参数
- [x] 真机触摸反馈：所有元素直接设置透明 `-webkit-tap-highlight-color`，清除 WebView 叠在毛玻璃上的系统方形点击底色；非键盘焦点 outline 归零，保留自定义 `:active` 与 `:focus-visible`。AI 助手单行输入区整条链路零阴影，提示用绝对定位 toast 不撑高输入行
- [ ] 真机异常验收：通知与精确闹钟授权、真实到点通知、断网、AI/API 报错、杀后台、手机重启、改时区、语音、动态图标、签名升级安装
- [ ] 用户真实账号联调：OpenAI 兼容模型对话闭环（纯内容便签/有时间备忘录/缺时间追问/精确删除/多候选/去重）与 WebDAV
- [ ] GitHub Actions 对最新提交的构建结果确认

## 外部验收边界

- 当前开发环境不安装系统级 JDK/Android 工具链；本次使用已有 Node 24.24.0 与 `.tools` 中的临时 npm 12.2.3 完成锁文件生成、类型检查、测试、Web 构建和 Capacitor 同步，临时工具不进入版本控制。
- 本地未运行 Gradle/Android 构建；签名 APK 由 GitHub Runner 执行，若 Runner 报错则继续按日志修复。
- 自动化基线：类型检查、27个测试文件147个用例、Vite 8.4.6生产构建、Capacitor 9.2.1同步通过。v13 nullable ring_count迁移测试、单卡1/3固定与全局跟随/重排保持测试、待提醒/已提醒/已关闭/到点待确认scheduled的listCards与排除completed/deleted测试通过；v14可空便签分类及删除分类置空、便签新建/编辑归类、分类转移/删除同步、软删除列表、普通/已完成便签恢复与重复恢复拒绝测试通过；v15 ai_messages.metadata迁移、新增/修改/删除/重复添加/自然语言撤回的卡片数据、确认与已撤回回写及普通聊天不变由tests/assistantCards.spec.ts验证通过；初始化3用例覆盖配置/数据范围与系统闹钟取消失败保护；常规reconcile跳过已注册scheduled、恢复模式显式重建的原生调用边界由reminder用例覆盖；备忘录store新增缓存先显/后台补齐用例；releaseMetadata2例、updateService5例与memoSort3例覆盖发布清单、更新回退/持久化和展示排序。左上角便签图标浮层分类横滑、重启/恢复按钮和分类选择器观感、不设“已过期”后的闹钟界面状态切换与真实响铃回传仍需用户真机确认。Android OkHttp WebDavPlugin、LocalBackupPlugin、AppUpdaterPlugin、setAlarmClock/FGS铃声服务必须由GitHub Actions编译和用户真实WebDAV账号/真机验收。
- 原生提醒、语音、动态图标和升级安装必须以真机结果为准；仅通过 TypeScript 单测不视为原生验收完成。
- [x] 闹钟次数单卡锁定反馈：`AlarmView` 次数下拉未选择时白底跟随全局；展开时触发按钮与下拉选项都白底黑字；选择收起后显式 `ringCount` 为 1/3 的 `.locked` 为浅灰底黑字（`#f3f4f6/#111827`），再次展开恢复白底。`chooseRingCount` 仅在已有显式值等于所选值时跳过，NULL 卡片选到与全局默认相同也写显式值并重排；失败回读真实状态。`tests/reminder.spec.ts` 补充全局三次时主动选三次固定为显式3的断言，无需数据库迁移。
- [x] AI 助手发送一次点按：`AssistantView` 输入框增加 `composerInputRef`，发送按钮可发送时在 `pointerdown` 阻止默认焦点转移并直接调用 `send()`；`send()` 主动 blur 当前输入框和焦点后清草稿、保存用户消息并走模型；合成 click 因草稿已清空幂等。回车复用同一发送逻辑，streaming 时按钮仍由 click 调用 `store.stop()`，空草稿/语音态/停止不被 pointerdown 拦截；无数据库迁移，构建与用户真机点按确认。
- [x] AI 助手键盘弹出贴底：`assistantViewportHeight` 绑定 `visualViewport.height` 并在 visualViewport/window resize 同步，`assistant-page` 内联高度使聊天区与输入条位于键盘上沿；输入框 focus 立即及 90/220/360ms 调度 `restoreLatestPosition`，每次 resize 后下一帧再次滚到最新消息，blur/卸载清理监听、RAF 与定时器。键盘稳定后允许用户手动上滑历史；发送/消息追加/流式/会话切换保持原跟随，无数据库或模型改动，需真机确认各厂商 IME。
- [x] App 构建自动递增版本：`package.json/package-lock` 基线统一 `1.0.0`，新增 `scripts/appVersion.mjs` 读取基础主/次版本和 GitHub `GITHUB_RUN_NUMBER/GITHUB_RUN_ATTEMPT`，输出 `versionName=主.次.<run>[.<attempt>]` 与单调递增 `versionCode=run*1000+attempt` 到 `GITHUB_ENV`/步骤摘要。工作流安装 Node 后执行脚本，`android/app/build.gradle` 注入 APP_VERSION_CODE/NAME（本地缺省1/1.0.0），Artifact 名称带显示/内部版本。`tests/appVersion.spec.ts` 覆盖首次/后续/重跑/下一次运行/非法参数；不调用 API、不回写仓库、无需新权限或 Secrets。
- [x] 便签复制与独立删除：`useLongPressReorder` 已移除 copyDelay/onLongPressCopy 与2秒复制，长按只用于拖动；左滑删除、noteSwipe util与相关测试全部移除，卡片操作区按置顶、完成、复制图标、删除图标排列，复制直接剪贴板并toast，删除确认后软删除。新建便签底部保持备忘录同款 `.note-form-button`；便签详情移除窄屏两列断点，四个操作按钮始终一排。
- [x] 备份配置折叠、紧凑模式与目标复选：`BackupCenterPanel` 标题统一“备份配置”，左置chevron默认向右、展开旋转向下；默认收起本地目录/WebDAV配置，摘要显示路径与未配置/检测中/已连接/未连通，进入/保存/恢复后用真实testConnection校验，仅connected可选WebDAV。类型切换横向显示；`BackupPanel` 用39px扁平线框SVG按钮呈现手动/定时/自动，模式下方为本地备份/WebDAV备份复选，WebDAV不可用时灰显且点击提示。每范围targets独立持久化，自动备份只写勾选目标，全未选不执行，一成一败保留部分错误。`DefaultBackupAutomationService`/`BackupChangeDriver` 继续提供30秒轮询、2.5秒去抖、回前台补做和真实写入跟踪；集成测试覆盖目标分发。
- [x] 备份失败详细归因：`BackupScopeRuntime` 增加lastFailures(local/webdav/prepare+reason)、lastOutcome(success/partial/failed)、lastMode/lastInterval；自动执行快照计划，逐目标捕获原因。结果卡按模式显示“每小时定时备份部分完成/自动备份失败”，成功文件与失败明细分行、部分完成为琥珀、全失败红；手动导出/恢复反馈标明手动备份/恢复、目标、原因与排查方向，旧lastError兼容回退。集成测试覆盖WebDAV HTTP503部分失败与本地EACCES全失败/dirty重试。
- [x] 备份操作卡跟随复选与提示收起：本地/WebDAV操作卡按targets及连接状态条件显示，勾哪个显示哪个；模式改为手动/定时/自动，自动下按配置/数据分别说明每次修改配置/内容改动自动触发。手动导出/上传成功3秒自动消失，新提示与卸载清计时器；非成功手动提示和自动失败/部分完成卡带小×，`dismissResult`清空结果/错误/dirty但保留lastAttemptAt不打乱定时。测试追加关闭后状态断言，文档同步。
- [x] 提醒时间表达与界面回调：自然语言入口升级蓝紫青渐变胶囊白色扁平图标；MemoEditorView新增计划/提醒双时间预览与识别摘要，显式提前/延后覆盖默认关闭；AssistantActionCard写入before/after并在新增卡去掉添加时间，展示计划/提醒时间与提前/延后胶囊；独立统计页只留汇总卡和模型统计；便签详情四按钮单排；闹钟次数锁态改为更浅灰 `#f3f4f6`。测试更新提前30分钟计划18:00/提醒17:30，移除noteSwipe用例后23文件132用例全通过。
- [x] 闹钟次数下拉避让底部工具栏：`AlarmView` 原 `.alarm-ring-menu` 固定向下且 `.alarm-row.menu-open` 使用高于底部导航的层级，靠近屏幕底部时会压住工具栏。现按次数按钮、底部导航顶边及视口高度计算上下空间，下方放不下且上方更大时用 `.drop-up` 向上展开；滚动/窗口尺寸变化即收起。展开卡片由 `z-index:46` 降为 `29`，低于 BottomNav 的 `30`，移除次数控件常驻高层级；未改白底选项、锁定浅灰态及次数持久化。
- [x] 备份恢复内重置与初始化：`BackupCenterPanel` 底部新增 `InitializationPanel`，名称“重置与初始化”，提供“配置初始化 / 数据初始化”。点击后进入5秒只读倒计时，归零后再手动确认，可取消且卸载清理。配置初始化清空模型及 Secure Storage API Key/WebDAV密码、`app_settings`、提示词版本/自定义内容、智能体绑定与参数，恢复默认偏好、默认 brain 图标、分类全部筛选并重建内置智能体，保留业务数据与 onboarding 状态；数据初始化先取消全部原生闹钟，任一失败不删库，成功后按反向外键顺序清空11张业务表、已触发队列与分类筛选，保留配置/密钥/图标/偏好。显式初始化使用原始驱动避免触发自动备份；成功后备份页刷新偏好、模型能力、WebDAV与目录，`assistant.$reset`并刷新备忘录store。`tests/initialization.spec.ts` 3用例通过。
- [x] AI 修改卡确认/撤销按钮贴底：定位自动滚动 watch 未追踪 `store.streaming` 结束和 `actionableActionCardId`，导致 footer 在回复完成后才增高并被聊天滚动区裁到输入条边界外。现监听最后消息 streaming、全局 streaming 与可操作卡 ID；普通更新平滑跟随，可操作修改卡出现时 `restoreLatestPosition` 等待 nextTick+RAF 后按最终高度 auto 贴底。聊天区底部间距提高到28px、scroll-padding30px；确认/撤回/消息存储逻辑不变。
- [x] 备忘录卡片/详情双时间：`MemoCard`有scheduledAt时渲染计划时间、提醒时间上下两行，优先使用列表`reminderAt`，无提醒显示未开启；提醒开启且与计划不同时浅红底+左线+加粗红字，提前/延后红字移入提醒行并保留，卡片其余区域不变。`MemoDetailView`加载和操作后回读reminder，将计划/提醒移到最前并显示偏移/状态，创建时间移到末尾；计划时间picker与提醒重排行为保持。
- [x] 双时间配色回调：时间区改成一张淡蓝色小卡，计划与提醒两行都在卡内；提醒开启且时刻不同时仅提醒行用柔蓝文字加粗，详情同步淡蓝强调，均去除红色背景。提前/延后提醒文字移回卡片底部原信息行的分类后、创建前并保持红字；其他卡片区域和提醒逻辑不变。
- [x] 卡片正文收口与标题下提醒：`MemoCard`删除正文摘要渲染和`.memo-summary`，完整正文仅在详情页；把提前/延后红字独立成`.memo-reminder-lead`，置于标题正下方、淡蓝双时间卡上方。无提醒时标题与底部meta保留8px间距，其余分类、双时间、状态、操作与提醒逻辑不变。
- [x] 卡片底栏合并：`MemoCard`删除创建时间与`.memo-meta`，分类/未分类下拉和优先级放入左侧`.memo-footer-meta`，与右侧完成/喇叭/删除同一行；统一按钮27px高、bottom10px，常规卡37px底内边距，删除/批量态取消预留并恢复普通流。淡蓝时间卡压缩行高23px、间距3px、内边距7px并去掉底margin，卡片整体更紧凑。
- [x] 底栏重叠修复：绝对定位预留37px被全局`.memo-card padding !important`覆盖导致分类行压住时间卡。现改为正常流`.memo-footer` Flex：左侧分类/优先级，右侧完成/喇叭/删除，移除按钮absolute与所有固定padding特判，由内容自然撑高；时间卡结束后margin-top10排底栏，passive态22px。
- [x] 分类全量下拉：`MemoCard`普通卡片不再保留静态分类标签，已分类/未分类统一为`.category-trigger`下拉；菜单新增未分类首项、当前项高亮勾选、选项省略与纵向滚动。`chooseCategory`接受`string|null`，`MemoHomeView.setCategory`同步类型并继续调用`MemoStore.updateMemo`；批量态仍只读。
- [x] 备忘录切回静默刷新：`MemoStore.initialize()`已初始化时走`refreshAll({silent:true})`，不清列表/不切loading；仅首次显示“加载中…”，分类后将统计/列表/时间监听并行。`BottomNav`跨页签只reset筛选不查询，避免与挂载重复；当前页重复点击仍重载。新用例验证外部新增后缓存先显、后台补齐。
- [x] 分类下拉点外隔离：关闭层由卡片内`fixed`改为Teleport到body的全屏z44遮罩，当前菜单卡片z45；pointerdown.stop后由click.prevent.stop关闭并吞掉首次点击，避免命中其他卡片RouterLink。
- [x] 当前卡片同页隔离：`MemoCard`根`click.capture`在菜单开时只放行`.category-menu/.category-trigger`，当前卡片正文/优先级/完成喇叭删除首次点击被拦截并关闭菜单，不导航不触发按钮；第二次恢复正常。批量选择逻辑合并到同一capture handler。
- [x] 记录侧栏首击隔离：便签records-dismiss、闹钟history-dismiss、AI历史history-dismiss原pointerdown立即删遮罩导致click穿透；统一改pointerdown.stop+click.prevent.stop后关闭，加aria-hidden/touch-action:none，抽屉层级和内部操作不变。
- [x] 闹钟进页性能优化：定位 `AlarmView.load` 阻塞等待 `reconcile` 且常规 SQL 把所有 `scheduled` 都逐条重新注册为根因。`reconcile(now, {includeScheduled:true})` 仅用于备份恢复和从权限设置返回；默认只补无 reminder 行的定时事项并重试 failed，已有 scheduled 继续由原生 AlarmManager、开机/时间广播与冷启动 `rescheduleStored` 后台维护。闹钟页先 `syncTriggered` 后并行取设置/卡片/历史/权限并立即展示，权限五项并发，reconcile 改为单飞后台任务并在 synced>0 时刷新列表；新用例验证 routine 零次 native schedule、restore 一次。
- [x] 四点手柄防误触：`LongPressReorderOptions` 新增 `handleDelay=180ms`，手柄pointerdown不再preventDefault、setPointerCapture或直接进入dragging，只启动确认计时并屏蔽本次click。静止满180ms后走`armFromCard`进入drag-ready/轻震/捕获，之后超过4px才拖动；确认前移动超过8px则清计时、释放状态和点击抑制，把纵滑完整交给原生滚动。`.reorder-handle`静止态改为`touch-action:pan-y`，仅父卡片drag-ready/dragging时为none；主体600ms与备忘录/便签共用逻辑不变。
- [x] GitHub Release 与更新管线：Actions普通push仍只构建Artifact，手动dispatch默认发布；releaseMetadata生成`AI-Memo_v<version>.apk`与SHA/update.json并`gh release create --latest`。关于AI-Memo展示版本和检查更新；DefaultUpdateService解析校验清单、整数versionCode比较、HTTPS加速前缀优先+官方回退；AppUpdaterPlugin流式下载/进度/取消/长度与SHA校验、缓存路径/包名/更高版本预检、未知来源授权与FileProvider系统安装器；加速源入配置备份。
- [x] 更新文案/产物微调：关于AI-Memo移到设置最后；普通Actions构建即复制`build-output/AI-Memo_v<version>.apk`并上传，Artifact压缩包内APK名称同步版本化；更新加速器未配置时默认`https://ghproxy.com/`，自定义配置优先，About项改名“加速器配置”并显示ghproxy占位示例/默认摘要、“保存配置/恢复默认”。
- [x] 更新反馈后台持久化：检查说明缩短；useUpdateStore全局持有检查/下载/安装状态，About卸载不中止Promise，关键phase/checkResult/error/progress/path写update.state.v1，重新进入/重启恢复；中断的checking/download转可重试反馈。
- [x] 备忘录筛选排序：列表标题最右图标打开不透明菜单，支持优先级/到期时间/创建时间/标题四类双向循环，置顶优先、缺到期末位；活动项箭头↕/↑/↓与方向说明，第三次/恢复默认清除；启用时隐藏四点手柄并暂停拖拽。后续按反馈精简为仅优先级/到期时间、125px半透明卡、行内无解释并在底部保留短提示。memoSort3用例通过。
- [x] 下载参数修复：AppUpdaterPlugin expectedSize 由 getLong 改为 getData().optLong，兼容小于2^31时桥接为Integer的Java值，修复更新检查成功后下载报“下载参数无效”。
- [x] 排序顺序/方向回调：菜单改为到期时间在上、优先级在下；due首次asc（剩余时间短→长）、priority首次desc（高→低），再点反向，三次默认；未启用箭头由↕改为空白框，仅活动显示↑/↓。
