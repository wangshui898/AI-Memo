# 变更日志

本项目从文档基线开始记录。格式参考 Keep a Changelog；应用尚未发布，因此没有版本号。

## [未发布] - 2026-12-29

### 备忘录频率下拉统一为完成按钮的扁平胶囊风格

- 备忘录卡片 `.repeat-trigger` 与 `.complete-button` 统一：浅绿透明底 `rgba(16,155,128,.1)`、绿色细边框 `.32`、文字 `#0f9b82`、min-height27、圆角999、font-size11、font-weight650，去掉紫蓝渐变、较重字重及 `inset 0 1px 0 rgba(255,255,255,.42)` 白色高光。
- 频率下拉展开态只将同色浅底加深为 `.16`，菜单当前项改用浅绿底/绿色文字/绿色勾选；深色主题同步为 `rgba(16,155,128,.16)`、边框 `.42`、文字 `#6fd8c4`，禁用灰态保持原有保留布局逻辑。
- 闹钟页一次/三次胶囊仍独立使用紫蓝渐变，不再描述为与备忘录频率胶囊同款。回归测试增加对频率 trigger 扁平配色、font-weight、无 linear-gradient/inset 的断言。类型检查、Vitest 34文件182用例、Vite生产构建通过。

### 滚轮改用真实几何中心定位，修复真机两格偏移

- 根因：上一版仍用固定 `index×34px` 推算目标 scrollTop，并用 scrollTop/34 推选中项；浏览器默认字体下高度恰好34px所以测试正确，但真机字体/WebView文本缩放会改变条目真实高度与起点，导致程序选15、视觉停在13，30→26、45→39，确认时间与显示时间不一致。
- `centerWheel` 改为读取滚轮容器与目标 option 的 `getBoundingClientRect()`，计算 `当前scrollTop + (option中心 - viewport中心)` 作为精确目标；后续 rAF/50/130/220ms 只重复 pin 该真实目标。
- `closestWheelIndex` 改为遍历每个 option 的真实矩形中心，用新增 `closestIndexToValue` 找到离滚轮中心最近的条目；删除运行时固定 `WHEEL_ITEM_HEIGHT` 倍数推算。
- 浏览器几何复测：在滚轮实际容器高度98.94px/102px变化情况下，点击00/15/30/45后中心最近的 option 分别精确为00/15/30/45，误差约0～0.00004px；选择小时09与分钟15后确认，详情显示并保存为“12月30日 周三 09:15”。
- 新增非均匀条目中心单测，并保留13/26/39不高亮、共享圆头返回按钮检查。类型检查、Vitest 34文件182用例、Vite生产构建通过。

### 快捷分钟严格匹配与实际分钟及圆润全局返回按钮

- 新增 `exactMinutePreset(minute)`：仅当前分钟与 0/15/30/45 完全相等时返回该值，其余（13、26、39、59）返回 null；分钟滚轮与底部快捷档共用此严格判断，不做就近取整/四舍五入，模板同时写 `.active` 与 `aria-pressed`。
- 浏览器逐项验证：选择13、26、39分时 wheel 当前项分别正确选中但底部快捷档 active 数均为0；选择00/15/30/45时分别只有自身 active 且 `aria-pressed=true`。
- 新增共享 `BackButton.vue`：采用本地 NaviX 项目 `M14.5 5.5 8 12l6.5 6.5`、2px stroke、round linecap/linejoin 的圆头线条，以及40px圆形毛玻璃底座和按压缩放。
- MemoDetail、NoteDetail、MemoEditor、SettingsView 全部改为引用 BackButton，移除字符 `‹`、原棱角按钮样式和设置页旧的尖角 path。
- 新增 `tests/backButton.spec.ts` 验证四入口共享组件与圆头路径；`localDateTimePicker`/`detailEditing` 补充快捷档严格相等测试。类型检查、Vitest 34文件181用例、Vite生产构建通过；390×844浏览器预览确认13/26/39不高亮、整刻分钟正确高亮、返回图标为圆头圆形玻璃按钮。

### 修复快捷分钟不定位并收紧默认字体层级

- 修复滚轮先乱滚再点 00/15/30/45 时不能定位的问题：点击快捷档或条目后写入 WeakMap 定位 token，260ms 内 `syncHourWheel/syncMinuteWheel` 忽略 scroll 回写；通过 `scrollTo` 在立即、rAF、50/130/220ms 连续 pin 到 `index×34px`，新点击会令旧 token 失效，避免旧惯性覆盖新目标。
- 移除滚轮上方“小时/分钟”标签及对应样式，时间面板 padding 收为 `8px 10px 10px`、gap 6px，保留固定选中带、三个可见行和 00/15/30/45 分钟快捷项。
- 默认字重重排：全局 body 15→14px、页面标题24→22px、弹窗标题19→18px；设置页标题21→20px、设置项名称15→14px；备忘录列表标题16→15px、便签列表标题15→14px。
- 备忘录详情页眉24→20px、主题20→18px（小屏17px）、标题输入14→13px、正文/编辑框14→13px、内容框78→68px且padding收为9×11、卡片padding17/15→14、详情行43→38px、操作按钮42→40px；时间卡标题与时间值略收小、堆叠间距收为8/11。
- 便签详情页眉24→20px、主题20→18px（小屏17px）、标题输入14→13px、正文/编辑框14.5→13.5px、正文面172→136px且padding收为11×12、外层padding18/15→15/14/13、元信息与操作间距收紧、按钮42→40px。五类字体缩放仍从100%起单独调整。
- 更新滚轮与字体回归断言。类型检查、Vitest 33文件179用例、Vite生产构建通过；390×844浏览器实测分钟滚轮从37分位置（scrollTop 1258）点击30分后定位到1020并选中30、摘要08:30，确认滚轮上方无“小时/分钟”；恢复默认字号后详情页视觉更紧凑。

### 详情标题改用内容框同类的浅色背景

- 排查确认标题框与内容框此前不是同一套：标题使用蓝紫青多色渐变、彩色描边和内阴影，因此仍像独立卡片；内容框则是白色/淡蓝半透明浅底。
- 备忘录 `.title-row` 改为与 `.content-view` 同类的白/淡蓝半透明浅底 `rgba(255,255,255,.38)→rgba(244,248,255,.24)`、淡蓝细边框、15px圆角，移除多色渐变、彩色描边和 inset 内阴影；保留 `padding:3px 6px`、紧凑高度、字号自适应和标题编辑逻辑。
- 便签 `.title-row` 改为与 `.content-surface` 同类的白/淡蓝/淡紫浅底、细淡边框和15px圆角，移除多色渐变及内阴影；浅底仍只覆盖标题和右侧操作，不延伸至正文。
- 更新详情结构回归断言与需求、架构、README和决策记录。类型检查、Vitest 33文件178用例、Vite生产构建通过；390×844浏览器预览确认标题框不再呈卡片式多色背景，与内容框风格统一且保持紧凑。

### 外观与布局改为默认收起的四折叠区

- `AppearancePanel` 从平铺配置重写为四个原生 `<details class="appearance-fold">` 折叠块，默认全部无 `open`；固定顺序为“主题配置 → 字体大小 → 分类排序 → 底部导航”。
- 每个摘要行把箭头放在最左侧，默认向右，`[open]` 后旋转 90° 向下；箭头后是主题图标、标题和动态摘要。主题摘要显示当前主题与卡片高度，字体摘要显示“五类文字独立缩放 · 设置项同步生效”，分类摘要显示可用分类数，导航摘要显示当前可见入口数。
- 原主题、主题色、卡片高度、圆角、模糊、通透度、恢复默认外观全部收入“主题配置”；字体大小区收入“字体大小”；首页分类顺序/显隐收入“分类排序”；主导航顺序/显隐收入“底部导航”。展开内容使用 `fold-body` 横向分隔线与向下 padding 展开。
- 字体五类说明补全设置页自身文字归属：页面与详情标题包含设置页标题；区块与卡片标题包含设置分组；正文包含设置项名称；按钮与表单包含设置选项、按钮、输入和下拉菜单；辅助与导航包含设置说明。字号变量与自适应高度逻辑保持不变。
- `tests/typographyPreferences.spec.ts` 增至4用例，新增验证四折叠顺序、默认无 open、左侧箭头先于图标、字体说明覆盖设置项文字。类型检查、Vitest 33 文件178用例、Vite生产构建通过；390×844浏览器预览确认默认四项收起、左侧箭头向右、主题/字体/分类/导航摘要正常，展开字体区后箭头向下且五类设置项说明完整。

### 五类字体缩放、卡片自适应与详情微调

- 外观与布局新增字体大小面板：页面与详情标题、区块与卡片标题、正文内容、按钮与表单、辅助与导航五类，每类 85%–125%、步进 5%、默认 100%，支持减号/滑块/加号独立调整、显示百分比、单独恢复默认字号；保存到偏好 localStorage，随配置备份/恢复，并纳入“恢复默认外观”和配置初始化。
- `preferences.ts` 新增 `FONT_SIZE_CATEGORIES`、`FontSizeSettings`、`normalizeFontScale`、`normalizeFontSizes`；读取旧偏好时自动补齐缺省值并把越界/非数字值夹取到合法档位；`apply()` 写入五个 `--font-scale-*` 根变量。全应用所有 CSS `font-size` 均改为 `calc(原字号px * var(--font-scale-类别变量))`，保留原有大小层级并立即响应设置。
- 65 处同时带字号与固定 `height` 的文字控件改为 `min-height:<原值>;height:auto`，使按钮、胶囊、状态、输入框、下拉和文字卡片随字号增长；`.stat-card` 改 `min-width + width:auto`，TopBar 搜索框与 BottomNav 改最小高度。图标、圆点、进度条、滚轮条目/选中带继续保留固定几何尺寸。
- 备忘录与便签详情标题背景进一步调浅：边框/渐变透明度降低，标题行 `padding:3px 6px`、圆角 14、`align-items:center`，高度由主题行高和右侧操作中较高者决定；标题字号增大时背景自动随之变高，小字号时保持紧凑。便签顶部背景仍严格止于标题操作行，不覆盖正文。
- 便签详情底栏在“删除”前新增“复制”按钮，非已删除状态顺序为完成/重启、返回列表、复制、删除；顶部状态右侧的复制图标保留。复制按钮复用现有一键复制和轻提示逻辑。
- 新增 `tests/typographyPreferences.spec.ts` 3 个回归：字体档位归一化与旧偏好补齐、五类缩放持久化/CSS变量/恢复默认、全量字号必须归属五类变量且任何带字号的样式块不得写死 `height`，同时断言统计卡/搜索框/底栏使用最小高度。类型检查、Vitest 33 文件177用例、生产构建通过；390×844 浏览器将五类均调至 125% 后确认统计卡、搜索框、底栏、备忘录卡片、详情标题/时间卡与便签四按钮均自适应无裁切，随后恢复默认与视口。

### 详情层次、内联取消与滚动时间选择

- 备忘录详情标题行增加浅蓝紫渐变底、描边和内高光，标题字重提升；正文移到下方独立面并把最小高度从 50px 提升到 78px，日常显示约两到三行。计划时间恢复时钟图标 🕒，提醒时间改为闹钟图标 ⏰，提醒偏移文案恢复红色 `--upcoming-accent`（深色 #ff9aa2）。
- `GlassDateTimePicker` 的小时/分钟加减按钮改为两个纵向滚轮：34px 条目、102px 视口、上下 34px 留白、吸附选中带和 `scroll-snap-type:y mandatory`；滚动位置通过 `wheelIndexFromScroll` 四舍五入并夹取，打开时定位当前值，点击条目或分钟快捷档会同步滚动。底部 `00/15/30/45` 四个快捷项、日历、快捷日期、清除、取消、确定全部保留。
- 备忘录与便签详情增加外部点击取消：捕获阶段监听 `document.pointerdown`，目标不在当前 `.title-editor`/`.content-editor` 时丢弃草稿；返回键、Esc 与新增的标题取消按钮执行同样逻辑，只有保存按钮或标题回车才写入。
- 便签详情移除覆盖到正文的 `.paper-glow` 大背景，改为 `.title-row` 自身的小范围浅蓝紫渐变底、细描边与 16px 圆角，背景只覆盖主题和右侧分类/状态/复制按钮；标题加粗至 750，正文纸面保持独立。
- 补充滚动索引取整/边界、两个滚轮结构、无加减按钮、`00/15/30/45` 保留、外部点击监听、取消按钮、提醒红字与图标、标题背景范围回归断言。类型检查、Vitest 32 文件174用例、Vite 生产构建通过；390×844 浏览器预览已核对标题底色、正文高度、红色偏移、时钟/闹钟图标、滚轮选中带、快捷分钟项、便签背景范围与外部点击不保存；真机滚轮触感与视觉由用户验收。

### 详情内联编辑、时间步进与关闭闹钟修复

- 备忘录详情顶部操作区顺序调整为分类胶囊 → 30px 响铃按钮 → 待办/已完成徽标，缩小分类与间距并保留标题独立视口，窄屏不再把喇叭挤出卡片。旧 `/memo/:id/edit` 只重定向详情，详情移除“编辑”入口；分类 AI 建议卡改为“查看详情”。
- 备忘录标题与正文改为点击就地编辑：输入态使用白色背景、蓝色描边与聚焦光圈，标题旁的保存按钮独占整行，正文旁提供取消/保存；保存直接经 `MemoStore.updateMemo` 回写并刷新 marquee 宽度。优先级改为详情内自绘下拉；分类/优先级遮罩 Teleport 到 body，首击只关闭菜单。
- 响铃开启时显示两张等宽渐变时间卡，计划与提醒均按“左箭头 31px + 时间壳 minmax(0,1fr) + 右箭头 31px”布局。计划箭头每次移动计划时间 ±15 分钟并保留日期时间面板；提醒箭头每次移动实际提醒 ±15 分钟，`shiftReminderOffset` 支持提前→准点→延后跨零点并同步 before/after 与原生任务，调整到过去时拒绝并保留原值。
- 便签详情重构为分层编辑页视觉：玻璃外层、paper-glow、独立标题面、正文纸面与三格时间信息。普通便签点击主题/正文进入白底蓝框内联编辑，分类放标题右侧胶囊下拉，状态徽标右侧增加复制图标；已完成/已删除历史详情只读，删除记录提供恢复入口。
- 便签记录浮层中已完成行继续可打开详情，已删除行非批量态也改为整行按钮进入只读预览；批量操作态仍只勾选，恢复/重启/删除按钮继续阻止冒泡。
- 闹钟卡片关闭后不再隐藏频率胶囊：胶囊保留但整行灰显禁用。仅在 `cancelled && repeatRule === null` 时锁定喇叭；每小时/每天/每周/每月关闭后仍可点喇叭，由 store 用 `firstFutureReminderOccurrence` 取最近未来时刻重新注册，恢复频率选择。
- 修复“7:20 已关闭、8 点冷启动仍响 7:20”的链路根因：`toggleMemoAlarm` 原先把过期校验放在取消之前，到点后关闭会直接抛错而未撤原生任务。现在已 scheduled 时无条件先取消；`NativeReminderPlugin.cancel` 同步 `commit()` 删除任务和 triggered 集合；`ReminderReceiver` 忽略已无待触发元数据的迟到广播；`syncTriggered` 跳过 cancelled/completed；`ReminderRescheduler` 在冷启动清理已过点的一次性残留并 cancel PendingIntent。
- 新增/补充回归：过期已开启任务仍可取消且调用原生 cancel、周期关闭任务按下一未来时刻恢复、取消后的迟到 triggered 回传不写历史、提醒箭头跨提前/准点/延后 15 分钟、独立编辑路由移除、便签历史预览结构、卡片灰显与喇叭锁定条件。类型检查、Vitest 32 文件172用例、Vite 生产构建通过；390×844 浏览器预览核对详情/内联编辑/便签历史预览/卡片灰显；Java 原生取消与真机冷启动由 Actions 和真机验收。

### 过期备忘录喇叭轻提示脱离页面排版

- 排查发现上一版虽然把过期喇叭错误从 `memoStore.error` 改为 `.alarm-toast` 的 `position:fixed`，但提示节点仍放在 `MemoHomeView` 的页面 `<section>` 内；在 Android WebView 中这仍可能受页面级定位上下文影响，真机显示为进入内容流并把后续卡片向下推开。真机表现说明仅写 `fixed` 的隔离不够可靠。
- `MemoHomeView` 将 `alarm-toast` 的 `Transition` 整体放入 `<Teleport to="body">`，提示实际挂载到应用根节点之外；保留顶部安全区偏移、z72、不透明主题渐变、`pointer-events:none` 与约 2.6 秒自动消失，并增加 `isolation:isolate`。它不再占用备忘录页面任何布局位置，也不受列表节点或页面级包含块影响。
- 过期喇叭新增同步直达分支：根据当前卡片 `scheduledAt <= Date.now()` 直接调用轻提示并返回，不再先进入 `memoStore.toggleMemoAlarm` 的异步拒绝链，也不会写入占据文档流高度的 `error-banner`；其它闹钟切换失败同样统一走该轻提示。提示计时器与卸载清理规则保持不变。
- 新增 `tests/memoAlarmToast.spec.ts` 2 个回归用例：使用 Vue SFC 解析确认 toast 的 Transition 位于 `Teleport to="body"` 内且样式维持 fixed，并确认过期反馈直达 toast、不写布局错误横幅。类型检查、Vitest 31 文件165用例与 Vite 生产构建通过；Android WebView 真机动画、点击与滚动位置保持由用户验收。

## [未发布] - 2026-12-26

### 每小时重复、详情操作区重构与长标题横向滑动

- 重复频率新增 `FREQ=HOURLY`（每小时），卡片下拉顺序为不重复、每小时、每天、每周、每月；编辑页、AI 固定协议、自然语言表单、Alarm 标签、JS 周期推进、Android `ReminderReceiver/ReminderRescheduler` 与 SQLite 持久化全链路支持，过点首次时间按小时顺延；月重复 `BYMONTHDAY` 锚点逻辑保持。
- Memo 详情移除时区行，并将分类从列表行移到标题右侧操作区。顶部从左到右固定为小胶囊分类下拉、待办/已完成徽标、响铃开关；分类按钮与状态/喇叭同高，菜单仍使用不透明渐变。
- 新增详情响铃开关并回读 reminder：`alarmActive=reminder.status==='scheduled'` 时成组显示计划时间与提醒时间；点击顶部喇叭关闭后两行立即收起，重新开启后动态恢复；开启状态下保留计划时间编辑与原提醒重排逻辑。
- 详情标题 h2 改为固定宽度视口（flex:1/min-width:0/overflow:hidden），右侧操作区 z2/flex:none 不收缩，标题不能覆盖分类下拉。仅当文字宽度超过视口时克隆文本并横向循环滑动，时长按内容距离动态计算；窗口 resize、分类名/状态/闹钟导致可用宽度改变时重新测量，短标题保持静止，减少动态模式停用动画。
- 本次提交正文标记 `重大更新: true`，发布清单写入 `majorUpdate: true`，用于让已安装支持自动检查版本的客户端弹出更新框。类型检查、Vitest 30 文件163用例、Vite 生产构建通过。

### 设置页重排与说明图标轻提示

- `SettingsView.sectionIds/rows` 同步调整为：用户头像、分类管理、外观与布局、模型配置、智能体设置、闹钟设置、APP 图标设置、备份与恢复、统计功能、权限检查、关于 AI-Memo；闹钟设置紧邻 APP 图标上方，备份与恢复紧邻统计功能上方，既有路由别名与分区组件不变。
- 新增通用 `SettingInfo.vue`：标题后的 21px 圆形信息按钮，默认不显示说明；点击根据按钮位置计算 fixed 浮层坐标、276px 上限宽度和可用高度，Teleport 到 body 的不透明渐变轻提示支持滚动、点击外部、窗口 resize/scroll 和系统返回关闭，完整适配深浅主题与减少动画。
- 闹钟设置移除默认行为长段落、各模式卡片小字与平台说明，改为默认闹钟/提醒方式/响铃次数标题后的说明图标；提醒方式卡片收成四枚纯文字按钮，Android 系统闹钟边界与声音/震动组合均点击图标查看。备份恢复、WebDAV、初始化、模型、智能体、关于、权限、头像、APP 图标、分类管理中的静态说明同步迁移为说明图标；动态状态、错误、文件名和用户数据继续直接显示。
- 备份/初始化、模型、智能体等设置页标题行补充紧凑 flex 对齐；通知、保存结果、失败原因等动态信息未隐藏。类型检查、Vitest 30 文件163用例、Vite 生产构建通过。

### 模型配置卡片压缩、自绘下拉与刷新轻提示

- 已添加模型卡片高度压缩：移除常驻的接口/目录信息盒、测试结果行与“当前模型”小标题，仅保留“品牌/名称/Key 状态 → 当前模型下拉 + 图标刷新 → 一排胶囊操作”三层，品牌底座从 46px 收到 42px，卡片间距与底部操作区同步收紧。
- 模型选择由系统原生 `<select>` 改为自绘 `model-select-trigger / model-select-menu / model-select-option`：触发器保留圆角玻璃外观和旋转箭头，菜单使用不透明蓝紫青主题渐变、圆角与当前项紫色勾选，支持最大高度纵向滚动；Teleport 遮罩与卡片 click-capture 保证菜单外第一击只关闭，不穿透触发其他操作。
- 刷新按钮改为下拉右侧的 40px 纯图标按钮，加载时旋转；手动刷新成功后浮动轻提示“已刷新 N 个可用模型”，失败显示具体原因；连接测试也改为约 2.6 秒轻提示，不再常驻占用卡片高度。自动后台目录刷新保持静默。
- 同步补充深色模式、菜单弹出/收起、刷新/测试提示动画、窄屏及减少动态效果样式；模型更新、切换、默认、启停、编辑、删除和 SecureStorage 逻辑均保持不变。类型检查、Vitest 30 文件163用例、Vite 生产构建通过。

### 模型配置卡片视觉重构与重大更新验证

- `SettingsView` 移除 `:deep(.model-row)` 的统一透明/分隔线覆盖，`ModelManager` 中已添加成功的对话与语音模型改为独立圆角玻璃卡：蓝紫青渐变表面、左侧品牌色轨与柔光点缀、46px 品牌图标底座、名称/默认/停用徽标和 Key 安全状态点。
- 模型卡中部改为“当前模型”自绘下拉框（去除原生箭头并绘制右侧 chevron）与带旋转图标的刷新按钮；接口/目录消息和连接测试结果放入独立状态信息盒；底部操作改为测试、设默认、停用/启用、编辑、删除胶囊按钮，默认模型卡带柔蓝描边加强识别。
- 补齐深色模式卡片、品牌底座、下拉、刷新、状态与操作配色，以及 420px 以下移动端刷新按钮独占一行和减少动态效果规则；模型刷新、选择、连接测试、默认、启停、编辑与删除逻辑保持不变。
- 本次提交正文加入 `重大更新: true`，发布清单将写入 `majorUpdate: true`，用于在已安装支持该能力的 v1.0.109+ / v1.0.110+ APP 上验证启动或回前台自动弹出重大更新卡、关闭及 7 天忽略流程。类型检查、Vitest 30 文件163用例、Vite 生产构建通过。

### 提醒状态锁定、卡片文案精简与编号更新说明

- `AlarmView` 在提醒状态变为 `triggered/已提醒` 后，将一次/三次胶囊加入 `disabled-reminded`、设置原生 disabled 与“已提醒不可修改”说明，样式切为灰色且不可展开；后台轮询若发现当前展开菜单的提醒已触发，会自动收起菜单。
- 便签卡片底栏改为纯文字胶囊顺序“置顶 → 复制 → 完成”，删除右上角图标保持不变；复制图标改为“复制”两字并保留浅蓝按压反馈。
- 过期备忘录点击喇叭时不再写入会占布局的 `memoStore.error` 横幅，改由 `MemoHomeView` 的 `alarm-toast` 固定定位轻提示显示约 2.6 秒；toast 位于 z72，不改变卡片位置，长列表与当前滚动位置保持不动。
- `BackupCenterPanel`、`BackupPanel`、`WebdavConfigPanel`、`InitializationPanel` 精简介绍文案：移除 WebDAV 独立介绍卡，缩短目录/模式/自动备份/初始化说明与动态状态，仅保留操作必需信息、文件名提示、结果和错误原因。
- 新增 `scripts/releaseNotes.mjs`：从上一正式 tag 后的非合并提交完整消息中提取正文 `1.` / `1、` / 列表项，连续编号写为 `1. 2. 3.` 更新说明；某次提交正文没有编号时改用该提交标题，全部为空才使用版本兜底。Actions 先写提交消息文件再调用脚本，`releaseMetadata.mjs` 将编号说明同步写入 `update.json.notes`、`release-notes.md` 与 APP 更新卡；手动 dispatch 的 `release_notes` 仍优先。
- `README.md` 再次重构为 169 行功能展示型首页：移除安装下载与更新章节，增加“为什么是 AI-Memo”、一句话工作流、功能总览、自然语言示例、备忘/便签/提醒/语音/备份/外观使用指南、智能体流程与隐私说明；文档同步更新为 30 个测试文件、163 个用例。
- 新增 `tests/releaseNotes.spec.ts` 2 个用例验证跨提交编号提取、连续重排与标题兜底；类型检查、Vitest 30 文件163用例、Vite 生产构建通过。本次推送为普通自动发布，用于验收自动生成编号更新说明与更新卡展示。

### 更新卡按需显示进度、重大更新推送与 README 重构

- 更新弹窗从 `AboutPanel` 抽离为全局 `UpdateDialog`，手动检查和重大更新自动提示共用同一套不透明渐变卡片、中文更新说明、下载/重试逻辑。`phase=available` 时只显示版本路线与更新内容，不显示进度框，也不显示“准备下载”或校验说明；用户点击“下载并安装更新”进入 downloading 后才显示百分比进度条与已下载/总大小，进度区只保留字节数，不再附加解释段落。
- `update.json` 新增可选布尔字段 `majorUpdate`，缺省 false；`releaseMetadata.mjs` 默认写 false，`parseUpdateManifest` 兼容旧清单缺字段并拒绝非布尔值。`.github/workflows/android-build.yml` 新增手动输入 `major_update`，并允许提交正文 `重大更新: true` / `重大更新: 是` / `Major-Update: true` 或标题 `[重大更新]` 将清单置为重大更新。
- 普通更新默认保持手动：`useUpdateStore.checkMajorUpdateOnLaunch` 在 APP 启动与回前台静默请求清单（5分钟节流、单飞），仅当新版本可用且 `majorUpdate=true` 时才打开全局更新卡。右上角关闭只关当前一次；卡片提供“7天内不再提醒”，写入运行时配置 `update.major_snooze_until=Now+7天` 后关闭，忽略期内自动检查保持静默，过期后下次启动/回前台可再次提醒；手动进入关于页检查始终可用。弹窗开关与类型只存在内存，不进入普通备份。
- 重构 `README.md`：删除实现过程式和更新日志式长文，改成面向使用者的功能型首页：功能总览表、快速上手、自然语言示例、主要能力、下载安装、更新规则、隐私与技术栈；强调“模型负责理解、APP 负责可靠落地”和未配置模型仍可使用本地功能。
- `tests/updateService.spec.ts` 补充普通更新启动静默、重大更新自动弹出、关闭、7天忽略及过期恢复；发布脚本/清单测试补充 `majorUpdate` 默认值与校验。类型检查、Vitest 29 文件161用例通过；Java/Gradle 编译、Actions 提交参数解析与真机自动弹窗/忽略期由 Runner 和真机验收。

### 更新检查并行提速、中文发布说明与闹钟胶囊样式

- 备忘录卡片提醒频率的空值标签从“一次”改为“不重复”，与新增/编辑页选择器保持一致；选项现为不重复、每天、每周、每月，AI 结果卡同步显示。
- `DefaultUpdateService.checkForUpdate` 从先等加速源失败再请求官方源的串行策略改为**并行竞速**：同时请求加速 URL 与 GitHub 官方 URL，首个通过 `parseUpdateManifest` 的清单立即返回，慢源/无效 JSON/错误响应不会拖住可用源。检查时仍必须先验小清单：versionCode、versionName、APK 文件名、size、SHA-256、publishedAt；拒绝“先下载大 APK 再判断版本”的方案。APK 下载保持流式摘要，最终长度与 SHA-256 全量匹配后才可安装。
- `AppUpdaterPlugin` 新增独立 `manifestClient`：清单连接超时4秒、读取超时7秒；APK 下载继续使用连接15秒/读取60秒客户端。两项请求仍为 OkHttp `enqueue` 异步，不占用共享原生桥。
- GitHub Actions checkout 改取完整历史/tag，新增“生成中文更新说明”步骤：自动收集上一 `v*` tag 到 HEAD 的非合并提交标题，形成 `- 中文摘要` 列表；手动 dispatch 的 `release_notes` 优先。`releaseMetadata.mjs` 写 `release-notes.md`，同步把同一说明写入 `update.json.notes`，`gh release create --notes-file` 发布；APP 更新大卡直接显示这些本次更新内容。后续提交标题统一采用简体中文总结。
- 闹钟卡片“一次/三次”控件改为与备忘录频率胶囊一致的紫蓝渐变、圆角、右侧下拉箭头和同款不透明渐变菜单；锁定单卡设置后增强渐变与阴影表示锁定。移除旧白底/浅灰锁定样式；遮罩通过 Teleport 挂到 body，首击只关闭菜单，点同卡空白也由行处理器收起。
- `tests/updateService.spec.ts` 新增“慢加速源挂起时官方源仍快速完成”的并行竞速回归；`tests/releaseMetadata.spec.ts` 验证中文更新说明文件写出，提醒测试补充“不重复”标签。类型检查、Vitest 29 文件159用例、Vite 生产构建通过；Java短超时/并行请求、Actions tag 历史与更新卡展示由 Runner/用户真机验收。

### 周期提醒、更新链路与系统返回体验

- **每天/每周/每月重复提醒**：固定协议解锁 `repeat_rule=FREQ=DAILY/WEEKLY/MONTHLY`；`ChatService` 创建备忘录时注册周期原生任务，首次时间已过由 `firstFutureReminderOccurrence` 按本地日历顺延下一次。手动自然语言表单同步支持合法周期与顺延；不支持的高级规则明确拒绝且不写库。`reminderRepeat.ts` 统一标签、规范化、推进和未来时间计算；月重复内部带 `BYMONTHDAY=N` 锚点，短月落到月末后下月恢复原日号，原生 Rescheduler 与 JS 推进保持一致。`ReminderService` 新增 `setRepeatRule` 并保留原提醒时间/次数。
- **卡片布局与频率控制**：备忘录删除图标移到右上角；底栏右侧固定为频率胶囊→喇叭→完成（完成最右），开启闹钟时显示一次/每天/每周/每月下拉，关闭后胶囊消失；Memo 查询回读 `r.repeat_rule`。已过期卡片喇叭视觉自动关闭，底层保留旧状态，点击继续走“已过期不可开启”提示。便签删除移到右上角，底栏只留置顶/完成/复制，两行结构防误触。
- **撤回按钮 5 秒自动隐藏**：`assistantUndo.ts` 以修改卡 `occurredAt+5000ms` 判定按钮窗口，`AssistantView` 在回复完成/重开后按截止时间调度隐藏；旧会话不会重新出现过期按钮，自然语言撤回与安全回滚不变。
- **Actions 自动正式发布**：`.github/workflows/android-build.yml` 在 `main` push 时自动生成 `AI-Memo_v<versionName>.apk`、`update.json` 并 `gh release create --latest`，保留版本化 Artifact；手动 dispatch 仍可填写说明或关闭发布。
- **更新大卡片与安装闭环**：新增不透明渐变更新的居中大卡，集中显示当前/最新版本、APK 大小、可滚动说明、百分比进度、阶段和错误；下载失败可从 error 状态重试。`reconcileInstalled` 在本机 versionCode 追平清单后清除旧待更新状态，避免新版本重启仍显示“发现新版本”。
- **原生更新不再堵桥**：`AppUpdaterPlugin` 清单请求与 APK 下载从同步 `execute()` 改为 OkHttp `enqueue` 异步回调，进度/结果回投主线程；下载互斥改用 `AtomicBoolean`，取消/失败/成功均释放状态。系统安装器成功启动后 `finishAndRemoveTask` 关闭旧 APP 任务，避免返回旧页面继续操作或展示过期版本。
- **模型目录移除预置回退**：`ModelService` 仅返回厂商 `/models` 实际结果，刷新失败返回空列表和原因；新增 `fetchAvailableModelsForDraft` 让新建/编辑表单在保存前凭已填 Key 刷新。`ModelManager` 不再预选第一个内置模型，`AssistantStore` 不再把预置模型拼入下拉；品牌/接口模板仍保留用于图标和地址。
- **系统返回键逐层**：`main.ts` 优先处理确认框/弹层处理器，再沿 `history.state.back` 逐级后退，深层直达无历史才回落父页；助手/闹钟历史抽屉、模型菜单、卡片下拉、备忘录排序/批量/分类菜单均可被返回键先关闭。主界面 `/memo` 首次返回由 UI store 显示约 2 秒提示条，窗口内第二次才退出；新增 `backNavigation.ts` 纯函数回归窗口边界。
- **验证**：新增 `assistantUndo.spec.ts`、`backNavigation.spec.ts`，扩展提醒周期/月末锚点/频率切换、模型在线目录/草稿刷新、更新失败重试/升级清旧状态用例；类型检查、Vitest 29 文件 158 用例通过。Java/Gradle 未在本机安装环境编译，异步 OkHttp、安装器关闭任务、自动 Release 真机下载及并发响铃/便签读取需由 GitHub Runner 与用户真机验收。

### AI 修改默认生效，移除无业务意义的确认按钮

- 修改操作原本就在 `ChatService/AssistantOperationService` 回读成功后立即写入 memo 并同步提醒；旧绿色“确认”只把 `ai_messages.metadata.feedback` 从 pending 改 confirmed，不再次执行业务。现从 `AssistantActionCard` 删除确认按钮和 confirm emit，仅保留黄色“撤回本次修改”。
- `AssistantView` 删除 confirmCorrection/feedbackBusyMessageId 与 `@confirm`；`AssistantStore.confirmActionCard` 移除。点按钮仍通过 `sendCorrection()` 发送自然语言撤回，走安全回滚并更新原卡 reverted。旧 confirmed 元数据、解析与只读状态 footer 保留兼容。
- `tests/assistantCards.spec.ts` 改为直接构造旧版 confirmed 卡片验证兼容读取，同时继续验证 pending 修改可安全撤回与元数据持久化；类型检查与3个卡片用例通过。

### 文档基线 V5.0 全量对齐

- 新增 `docs/requirements/AI智能备忘录产品与开发基线v5.0.md` 作为唯一当前需求与重建基线，覆盖产品定位、技术栈、信息架构、16表数据库与v15迁移、备忘录/便签/分类、视觉与手势、单一AI协议/结果卡、模型与云语音、原生提醒、备份/WebDAV/初始化、GitHub Release/App更新、隐私、验收、重建顺序与限制。
- 重写 `docs/AGENTS.md`、`docs/ARCHITECTURE.md`、`docs/PROJECT_STATUS.md`、`docs/REQUIREMENT_TRACEABILITY.md`、`docs/planning/DEVELOPMENT_PROGRESS.md`、`docs/OPEN_QUESTIONS.md`，移除六智能体/Tool Calling/系统语音/旧SDK等已失效的当前口径；历史 CHANGELOG 保留。V4.3 Markdown 标记历史归档，旧 DOCX 不手改。
- 统一当前自动化事实：数据库 v15、27个测试文件147用例、Vue3.5.48/TS6.0.3/Vite8.4.6/Capacitor9、Node24/npm12/JDK25/SDK37；真机/真实账号/Actions发布继续明确列为外部待验收。
- README 文档索引新增 V5.0、决策记录并注明 V4.3 归档；本次仅文档调整，类型检查、147用例、生产构建和 Capacitor 同步结果沿用当前代码基线。

### 排序默认方向与菜单顺序调整

- `MemoHomeView` 排序菜单顺序改为“到期时间”在上、“优先级”在下。到期时间首次点击为 `due asc`（计划时刻从近到远，即剩余时间短→长），第二次为剩余时间长→短；优先级首次点击改为 `priority desc`（紧急→重要→普通），第二次才为低→高；两字段均为第三次恢复默认。
- 未启用的排序箭头不再显示 `↕`，只保留原来的空白圆角背景框；活动项仍只显示 `↑` 或 `↓`。底部短提示、半透明窄菜单、置顶优先、缺到期末位、同值稳定和排序时暂停拖拽保持不变。
- `tests/memoSort.spec.ts` 更新优先级高→低→反向→默认断言，到期首次升序与同值稳定回归通过；类型检查、3排序用例、147全量用例与生产构建通过，菜单顺序与空白箭头框由用户真机确认。

### 精简排序菜单并修复低于 Int 上限的 APK 大小桥接

- 备忘录筛选排序只保留“优先级、到期时间”两项，`memoSort.ts` 移除 created/title 字段，默认方向统一为先升序再降序、第三次恢复默认；其它置顶优先、缺到期末位、同值稳定规则保持。`MemoHomeView` 行内不再显示方向解释小字，只保留箭头与名称；底部提示压缩为“再点换方向，三次恢复默认”。
- 排序浮层从 `min(78vw,250px)` 的不透明渐变改为 `min(39vw,125px)` 约半宽的半透明主题渐变毛玻璃（浅色 .68～.74、深色 .76～.80，blur20px），缩小箭头/行高/内边距与标题恢复按钮。菜单仍定位标题工具区最右，Teleport 遮罩关闭逻辑与排序暂停拖拽保持。
- 下载参数无效根因：APK 大小通常小于 `2^31`，Capacitor 将 JS number 解成 Java Integer，而 `PluginCall.getLong("expectedSize")` 在该类型下可能返回 null，导致 native 校验 `expectedSize<=0`。`AppUpdaterPlugin` 改为 `call.getData().optLong("expectedSize",0L)`，兼容 Integer/Long/Double，其余 URL/文件名/SHA/大小校验不变。
- `tests/memoSort.spec.ts` 调整仍为3用例，覆盖两字段方向循环、到期双向/缺省末位、同值原序；排序/更新专项8用例、类型检查与生产构建通过。Java `optLong` 修复需由GitHub Actions重新编译，真实更新下载与半透明窄菜单由用户真机验收。

### 检查更新后台持久化与备忘录筛选排序

- “关于 AI-Memo”的检查说明精简为“从 GitHub Release 获取正式版本”。新增 `useUpdateStore` 全局 Pinia store：检查中、已是最新、发现版本、下载进度、权限/安装器、错误和已下载路径由 store 持有；点击检查后离开页面不会取消 Promise，返回时直接读取当前状态。关键阶段写入 `app_settings['update.state.v1']`，重启后恢复最近结果；若上次停在 checking/downloading 等不可恢复阶段，则提示重新检查或重新下载。
- 加速器保存仍走配置项并会重置旧检查反馈为 idle；`AboutPanel` 改为从 store 执行检查、取消、下载与继续安装，不再因路由切换丢失反馈。该状态键不进入配置备份；配置初始化清空 `app_settings` 时一并恢复初始 idle。
- 新增 `src/utils/memoSort.ts` 与 `tests/memoSort.spec.ts`：`nextMemoSort` 采用首次点选进入默认方向、再点反向、第三次恢复默认；优先级普通→重要→紧急/反向，到期时间临近/较晚且无时间项最后，创建时间最新/最早，标题按中文 locale 数字感知升降序。置顶项始终优先，同值保持原相对顺序；默认模式返回原顺序以保留手工拖动。
- `MemoHomeView` 在列表标题工具区最右侧加入筛选排序图标与不透明主题渐变菜单；每项前显示 `↕/↑/↓`，显示当前方向说明和活动圆点，支持恢复默认。排序作用于 `displayedMemos` 纯展示层，不改 SQLite；非默认排序时根拖拽直接返回且 `MemoCard.reorderDisabled` 隐藏四点手柄，恢复默认后继续原来拖拽。批量选择与统计数量仍对应完整当前结果集。
- `tests/updateService.spec.ts` 增至5用例，新增后台检查结果写入 `update.state.v1` 并在新 Pinia 实例 hydrate 恢复；排序新增3用例。`npm run typecheck`、Vitest 5 共 27 个测试文件、147 个用例、Vite 生产构建与 Capacitor 同步通过；切页后台继续、重启恢复、排序菜单触控和方向循环由用户真机验收。

### 关于入口移至末尾、默认 ghproxy 加速器与 Actions 内部 APK 重命名

- `SettingsView` 把“关于 AI-Memo”从 APP 图标前移到设置列表最后一项；`sectionIds`、模板与组件路由保持，当前顺序末尾为图标设置、统计功能、权限检查、关于 AI-Memo。
- `DefaultUpdateService` 新增 `DEFAULT_UPDATE_ACCELERATOR='https://ghproxy.com/'` 与 `getEffectiveAccelerator()`：未保存自定义前缀时默认先走 ghproxy，保存配置后使用自定义项，加速失败/无效内容仍自动回退 GitHub 官方；保存空值清回默认 ghproxy。`AboutPanel` 折叠项改名“加速器配置”，输入框浅色占位示例为 `https://ghproxy.com/`，摘要显示默认公共或自定义状态，按钮改为“保存配置 / 恢复默认”。
- `.github/workflows/android-build.yml` 在 Gradle `assembleRelease` 后无条件复制为 `build-output/AI-Memo_v${APP_VERSION_NAME}.apk`；普通 push 的 Actions Artifact 改为上传该文件，因此下载解压后 APK 不再是 `app-release.apk`。正式发布步骤的 `RELEASE_SOURCE_APK` 同样指向版本化产物，再生成 SHA/update.json 并上传到 Release。
- `tests/updateService.spec.ts` 补充默认 ghproxy 优先检查断言；发布/更新专项 6 用例、26 个测试文件 143 个用例、类型检查、生产构建与 Capacitor 同步通过；Actions 实际 Artifact 内容和真机默认加速器下载由用户 Runner/真机验收。

### Actions 发布正式 Release 与 APP 内检查、下载、校验、安装更新

- `.github/workflows/android-build.yml` 权限提升为 `contents: write` 并增加手动 `workflow_dispatch` 输入：普通 push 仍只构建 Artifact；手动运行默认 `publish_release=true`，可用 `release_notes` 填写更新说明。新增 `scripts/releaseMetadata.mjs` 把 `app-release.apk` 复制重命名为 `AI-Memo_v<versionName>.apk`，计算大小与 SHA-256，生成 `update.json`；发布步骤用 `gh release create` 创建 `v<versionName>` 正式 Release（`--latest`）并上传两个资产。
- 新增 `DefaultUpdateService` 与 `appUpdaterBridge`：从 `releases/latest/download/update.json` 读取最新正式清单，校验版本号/文件名/SHA-256/大小/时间，以整数 `versionCode` 判断是否更新。配置项 `update.accelerator_prefix` 只接受 HTTPS 前缀并纳入配置备份白名单；检查与下载均先尝试加速源，失败、返回非 JSON 或校验不符时自动回退 GitHub 官方地址。下载目录由版本与正式资产 URL 固定生成，不信任清单中的任意下载地址。
- 新增原生 `AppUpdaterPlugin`（OkHttp）：`fetchText` 限制清单最大 1MB；`download` 流式写入 `cacheDir/updates/AI-Memo_v...apk.part`，上报 `downloadProgress`，校验 Content-Length/实际大小/预期 SHA-256 后改名，支持 `cancelDownload`；`install` 校验缓存路径、APK 包名与更高 `versionCode`，无权限时打开 `ACTION_MANAGE_UNKNOWN_APP_SOURCES`，授权后通过 FileProvider 调起系统安装器。Manifest 增加 `REQUEST_INSTALL_PACKAGES`，MainActivity 注册插件；最终签名与覆盖安装仍由 Android 系统安装器校验。
- 设置列表在 APP 图标前新增“关于 AI-Memo”（APP 图标仍倒数第三）：`AboutPanel` 显示当前图标、`versionName/versionCode`，提供检查更新、发现新版本、更新说明、文件大小、进度条、取消下载、未知来源授权提示和继续安装；加速源支持保存、清空恢复官方。浏览器预览只显示版本并禁用 Android 更新操作。
- 新增 `tests/updateService.spec.ts` 4 用例与 `tests/releaseMetadata.spec.ts` 2 用例，覆盖版本化文件名/清单/校验和生成、非法清单拒绝、加速源失败回退、下载进度与回退、相同 versionCode 不更新、HTTPS 前缀与凭据拒绝。`npm run typecheck`、Vitest 5 共 26 个测试文件、143 个用例、Vite 生产构建与 Capacitor 同步通过；Java 插件与 Actions Release 需由 GitHub Runner 编译，真实 Release 检查、加速下载、未知来源授权、系统安装覆盖、数据保留由用户真机验收。

### 便签记录、闹钟记录与 AI 历史统一消费首次外部点击

- 根因：三类侧边记录面板的透明遮罩都在 `pointerdown` 阶段立即设置 `open=false` 并删除节点。手指随后产生 `click` 时遮罩已不存在，点击便穿透到原位置的便签卡片、删除按钮、闹钟/底部控件或 AI 消息，导致面板收回的同时打开详情或弹出删除确认。
- `NotesView.records-dismiss`、`AlarmView.history-dismiss` 和同样写法的 `AssistantView.history-dismiss` 统一改为：`pointerdown.stop` 只阻止事件继续传播，不关闭节点；完整的 `click.prevent.stop` 到达后再关闭面板。第一次外部点击由遮罩自身消费，第二次点击才命中下方界面。
- 三层遮罩均补 `aria-hidden=true` 与 `touch-action:none`，收起动画期间不会误滚背景列表；面板本体 z-index 仍高于遮罩（便签/闹钟54→55，AI历史51→52），内部分类筛选、恢复/重启/批量、删除、清空和会话打开逻辑不变。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、137 个用例、Vite 生产构建与 Capacitor 同步通过；便签记录点卡片/删除/恢复首下只关闭、闹钟记录点列表/按钮首下只关闭、AI 历史点消息首下只关闭，以及第二次点击正常生效由用户真机验收。

### 分类菜单展开时点当前卡片也只关闭，不进入详情或触发按钮

- 根因：当前展开菜单的卡片层级高于 body 遮罩，菜单才可操作；因此点到当前卡片的正文或底部按钮不会命中遮罩，而会直接触发当前 `RouterLink` 详情或完成/闹钟/删除按钮。
- `MemoCard` 根节点的统一 `click.capture` 检查 `categoryMenuOpen`：目标位于 `.category-menu`（菜单项/空列表）或 `.category-trigger`（当前分类按钮）时放行；当前卡片其余正文、分类标签内部非按钮区域、优先级和操作按钮首次点击均 `preventDefault+stopPropagation`，只设置 `categoryMenuOpen=false` 并返回，不执行目标 handler。关闭后第二次点击恢复正常详情/按钮行为。
- 原有批量选择态的根捕获逻辑合并进同一 handler：菜单关闭且 `selectable` 时继续阻止 RouterLink 并发出选择事件；非批量普通卡片直接放行。Teleport 外部遮罩对其他卡片/顶栏/底栏的行为保持不变。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、137 个用例、Vite 生产构建与 Capacitor 同步通过；当前卡片正文/完成/喇叭/删除首下只收菜单、第二下生效，菜单项/当前分类按钮/其他卡片/空白/批量选择由用户真机复验。

### 分类下拉外部关闭层移出卡片，第一次点旁白只收起菜单

- 根因：`.category-dismiss` 虽然使用 `position:fixed; inset:0`，但它位于带毛玻璃 `backdrop-filter` 的 `.memo-card` 内部；该祖先会为 fixed 子元素建立包含块，使透明层只覆盖当前卡片范围。点到别的卡片时实际命中的是目标卡片，于是菜单还没来得及关闭，目标 `RouterLink` 已跳转详情。
- `MemoCard.vue` 用 `<Teleport to="body">` 把分类关闭层挂到页面根层，设置透明固定覆盖全屏且 `z-index:44`：高于普通卡片/底栏，低于 `category-open` 当前卡片（`z-index:45`），所以当前菜单仍可操作，其余区域全部由关闭层接管。
- 关闭层不再在 `pointerdown` 提前自删，而是在 `pointerdown.stop` 后由 `click.prevent.stop` 完整消费第一次点击并设置 `categoryMenuOpen=false`；目标卡片不会收到这次点击，第二次点击才进入其正常详情/按钮行为。关闭层同时设 `touch-action:none`，展开期间不会误滚列表。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、137 个用例、Vite 生产构建与 Capacitor 同步通过；点其他卡片/空白/顶栏/底栏第一下仅关闭、第二下正常操作、点当前分类按钮切换、菜单内选项与长列表滚动由用户真机验收。

### 备忘录切回不再闪现“同步中”，改为缓存先显与后台静默刷新

- 原逻辑：`MemoHomeView` 离开页签即卸载，每次返回 `onMounted` 都调用 `MemoStore.initialize()`；store 已初始化时它无条件进入 `refreshAll()`，先把 `loading=true`，再串行读取分类、统计、备忘录与时间监听，所以标题旁每次都会短暂显示“同步中…”。`BottomNav` 在从别的页签点“备忘录”时还会先执行一次 `resetSmartFilter()` 重载，存在一次额外查询。
- `MemoStore.initialize()` 在 `initialized=true` 时改为 `refreshAll({silent:true})`：保留缓存列表、不切换 `loading`，后台重新读取最新分类/统计/列表/时间监听；只有首次无缓存的 `initialize()` 才设置 `loading=true`。`refreshAll` 新增 `silent` 选项，普通手动重试/操作后刷新仍可逐步显示加载状态，静默失败继续进入原错误处理。
- 首次初始化与刷新在 `loadCategories()` 完成后改为并行执行 `loadStats()`、`loadMemos()`、`loadTimeWatchlist()`，减少串行数据库 IPC 轮次。`MemoHomeView` 的提示改为仅在 `loading && !initialized` 时显示“加载中…”。`BottomNav` 点击备忘录时仅当本来就在 `memo` 路由才立即重载筛选，从其它页签进入由挂载后的静默刷新统一处理，避免重复查询。
- `tests/memoCompletion.spec.ts` 新增回归：已初始化 store 在外部直接新增一条备忘录后再次 `initialize()`，调用瞬间 `loading` 保持 false、原缓存列表保持显示，Promise 完成后后台补齐外部新增项。`npm run typecheck`、Vitest 5 共 24 个测试文件、137 个用例、Vite 生产构建与 Capacitor 同步通过；切页首屏、后台数据更新、首次启动加载提示和真机观感由用户验收。

### 备忘录卡片所有分类均可下拉切换

- `MemoCard.vue` 不再把已有分类渲染为静态标签：普通卡片只要不处于批量选择态，就把当前分类图标/名称或“未分类”统一渲染为 `.category-trigger` 下拉按钮，带展开箭头、保存中状态和“当前分类”无障碍说明；批量选择态仍显示不可操作的分类标签，避免误触。
- 分类菜单新增首项“未分类”和当前项高亮勾选，列出 `enabledCategories`；选择“未分类”发出 `null`，选择具体分类发出对应 ID。`MemoHomeView.setCategory` 类型同步接受 `string|null`，继续走 `MemoStore.updateMemo` 保存、操作日志与列表/统计刷新，不新增服务或数据库逻辑。
- 菜单选项改为单行省略，分类名过长不会撑宽下拉；当前项用主题色和勾选图标标记，菜单仍可在分类较多时纵向滚动。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、136 个用例、Vite 生产构建与 Capacitor 同步通过；已分类/未分类下拉、清回未分类、当前项勾选、长分类省略、下拉滚动与批量态保护由用户真机验收。

### 修复备忘录底栏与时间卡重叠，改用正常流自适应高度

- 根因：上一版把 `.memo-footer-meta` 和三个操作按钮都设为 `position:absolute; bottom:10px`，依赖 `.memo-card` 的 37px 底部内边距预留空间；但 `main.css` 的全局 `.memo-card { padding: var(--card-padding-y) 17px !important; }` 覆盖了 scoped padding，实际只预留普通内边距，时间卡结束后底栏仍按绝对坐标压上来，分类行就盖住了淡蓝时间卡。
- `MemoCard.vue` 改为一个正常文档流的 `.memo-footer` Flex 行：左侧 `.memo-footer-meta` 放分类/未分类下拉和优先级，右侧 `.memo-actions` 放完成、喇叭、删除；移除所有底栏按钮的 `position:absolute/right/bottom` 和常规卡 37px 预留、回收站/批量态 padding 特判。即使全局毛玻璃 padding 带 `!important`、卡片高度模式变化或提醒/时间块高度不同，底栏也会在内容之后自然排版，不再依赖固定数值对齐。
- 底栏 `margin-top:10px; min-height:27px`，回收站与批量态无操作按钮时仅保留 22px 分类信息行；分类仍可在剩余宽度内裁切，操作按钮保持 27px 高和 6px 间距，本次修复不改变任何内容或提醒数据。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、136 个用例、Vite 生产构建与 Capacitor 同步通过；分类/优先级与时间卡零重叠、长分类、紧凑/标准/舒适卡片高度、回收站/批量态及按钮触控由用户真机复验。

### 备忘录卡片底栏合并分类与操作，移除创建时间

- `MemoCard.vue` 移除创建时间渲染与 `formatCreatedAt` 依赖；原 `.memo-meta` 行取消。分类/未分类下拉与优先级改放入底部 `.memo-footer-meta`，固定在卡片左侧并垂直居中，与右侧“完成 / 喇叭 / 删除”按钮同一行；分类过长时在剩余宽度内裁切，不挤压操作按钮。
- 常规卡片用 37px 底部内边距承接 27px 高操作栏，完成/喇叭/删除统一底边 10px，删除按钮从 29px 收至 27px 与其余按钮齐平。回收站与批量选择态没有底栏操作按钮，自动取消预留内边距并把分类/优先级恢复为时间内容后的普通信息行，回收站卡片同步变矮。
- 淡蓝双时间卡由 5px 行距、25px 行高、8px 上下内边距压缩至 3px、23px、7px，并移除底部外边距；标题、提醒偏移、时间卡和底栏之间的间距收紧。正文摘要仍不进入列表，完整正文继续只在详情页显示。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、136 个用例、Vite 生产构建与 Capacitor 同步通过；分类与三按钮同行、长分类截断、无创建时间、回收站/批量态高度、淡蓝时间卡和真机卡片整体高度由用户验收。

### 备忘录卡片移除正文摘要，提醒偏移移到标题正下方

- `MemoCard.vue` 不再渲染 `memo.content` 摘要和 `.memo-summary` 样式，列表卡片只展示标题、状态、提醒及时间等信息；完整正文继续由 `MemoDetailView.vue` 的正文区展示。
- “提前 N 分钟提醒 / 延后 N 分钟提醒”从底部 `.memo-meta` 移到 `.memo-card-top` 标题之后，使用单独的 `.memo-reminder-lead` 红字行；顺序变为标题 → 红色提醒偏移 → 淡蓝双时间卡 → 分类/创建/优先级与操作按钮。没有正文摘要后，无提醒卡片通过 `.memo-card-top + .memo-meta` 保留 8px 间距。
- 淡蓝双时间卡、提醒时间与计划不同时的柔蓝加粗、未开启状态、分类与操作区均保持；详情页正文与时间顺序不变，不涉及数据迁移或提醒逻辑。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、136 个用例、Vite 生产构建与 Capacitor 同步通过；标题下红字位置、无正文卡片高度、双时间卡间距及详情正文由用户真机验收。

### 卡片双时间改为淡蓝统一卡，提醒偏移回归底部信息行

- 按真机视觉反馈移除时间区域中的红色高亮：`MemoCard` 的计划与提醒两行现在统一放在一张淡蓝色圆角小卡内，使用 `rgba(79,140,255,.075)` 背景、淡蓝描边与 3px 柔蓝左内边线；两者时刻不同且提醒开启时，仅把提醒行标签与时间调为柔和蓝 `#4f78c9` 并加粗，深色主题对应半透明浅蓝。未开启仍显示“未开启”。
- “提前 N 分钟提醒 / 延后 N 分钟提醒”从提醒时间行移回 `.memo-meta` 原位置（分类之后、创建时间之前），继续沿用原有红色 `reminder-lead` 样式。卡片其他信息与按钮区不变。
- 详情页的提醒时间强调同步去除红色背景，改为同样的淡蓝描边、浅蓝底、柔蓝文字与左内边线；计划/提醒置顶与创建时间末尾的顺序不变。提醒计算、时间修改与重排逻辑未变。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、136 个用例、Vite 生产构建与 Capacitor 同步通过；淡蓝时间卡观感、提醒差异强调强度、底部红色偏移位置及详情配色由用户真机复验。

### 备忘录卡片与详情页明确拆分计划时间和提醒时间

- `MemoCard.vue` 在有 `scheduledAt` 时新增独立双行时间块：第一行固定为“计划时间 + 计划时刻”，第二行固定为“提醒时间 + 实际提醒时刻或未开启”。`reminderTime` 优先读取备忘列表联查得到的 `reminderAt`，旧数据缺少该值时按 `reminderTriggerAt(scheduledAt, before, after)` 计算；无提醒记录或提醒已关闭时显示“未开启”，不会把计划时间冒充提醒时间。
- 提醒启用且提醒时刻与计划时刻不同时，提醒行增加浅红底、3px 红色左内边线和加粗红字；两时刻相同则保持普通层级。原“提前 N 分钟提醒 / 延后 N 分钟提醒”红字完整保留并移入提醒时间行；分类、创建、优先级和卡片操作区不改变。
- `MemoDetailView.vue` 加载并同步回读当前 `reminder`，新增提醒时间行：显示实际触发时间，提醒开启且时间不同时使用同样的浅红强调；偏移文字继续使用红字，已关闭/未注册/已提醒状态以中性小标签补充。详情列表顺序改为“计划时间、提醒时间、分类、优先级、完成时间、时区、创建时间”，计划时间仍可直接通过自绘日期面板修改并触发原提醒重排逻辑，创建时间退到列表末尾。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、136 个用例、Vite 生产构建与 Capacitor 同步通过；提醒时间不同/相同/未开启的视觉层级、卡片高度、浅红强调与详情顺序由用户真机验收。

### AI 修改卡的确认/撤销按钮不再落在输入条下方

- 根因：`AssistantView` 的自动滚动监听只跟踪会话、消息数量、最后一条正文和建议数量，没有跟踪 `store.streaming` 结束及 `actionableActionCardId` 变化。修改回复写入时先按“尚无确认/撤销 footer”的高度滚到底；随后 `finally` 把 `streaming` 置为 false，`showFeedbackActions` 才成立并渲染约 50px 高的按钮区。由于聊天滚动区是 `overflow-y:auto` 的独立视口，增加的高度被裁在输入条上方边界之外，看起来就是按钮被输入框挡住。
- 自动滚动监听现同时跟踪最后消息 `streaming`、store 全局 `streaming` 与 `actionableActionCardId`。普通流式更新继续平滑跟随；当流式结束且出现可操作修改卡时，调用 `restoreLatestPosition()`，等待 `nextTick` 和下一帧 DOM/布局稳定后按包含按钮的最终 `scrollHeight` 自动贴底。确认、撤回或保存失败恢复 pending 时 ID 变化也会重新校正。
- `.chat-stream` 底部内边距由 18px 调为 28px，`scroll-padding-bottom` 由 20px 调为 30px，为最末操作卡保留清晰间距；输入条继续是 Flex 独立占位，不覆盖聊天内容。卡片确认/撤回、消息持久化和模型协议均未改动，无数据库迁移。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、136 个用例、Vite 生产构建与 Capacitor 同步通过；修改回复后按钮完整可见、确认/撤销触控、键盘弹出后再次贴底及不同屏高观感由用户真机验收。

### 四点手柄改为短按确认，避免起手滚动误触排序

- `useLongPressReorder` 新增 `handleDelay`（默认180ms）：四点手柄不再在 `pointerdown` 时 `preventDefault`、捕获指针并立即进入拖动，而是像卡片主体一样等待确认窗。按下手柄只锁定本次 click，不上抛详情；180ms 内任意方向移动超过原有 8px 阈值即清除计时、取消各层拖动状态并释放点击抑制，本次手势完整交给系统原生上下滚动。
- 手指在四点上基本静止满180ms后才由 `armFromCard` 进入 `drag-ready`、轻震并捕获触点；之后继续沿用 4px 起步阈值，移动超过4px才真正跟手排序。卡片主体仍保持600ms长按与同一组8px/4px阈值，备忘录与便签共用该 hook。
- `.reorder-handle` 的静止态由 `touch-action:none` 改为 `pan-y`，让 Android WebView 可以在确认窗前正常接管从四点起手的纵滑；仅父卡片进入 `.drag-ready` / `.dragging` 后，四点才切为 `none`。手柄提示文案统一改为“按住四点拖动”，不再宣称按下立即拖。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、136 个用例、Vite 生产构建与 Capacitor 同步通过；180ms 短按激活、确认前8px滚动让位、确认后4px拖动起步、滚动后恢复普通点击及真机触感由用户验收。

### 闹钟页进入时不再重复注册全部原生闹钟

- 根因是 `AlarmView.load()` 原本等待 `reconcile()` 完成后才关闭加载态，而 `ReminderService.reconcile()` 的常规查询同时包含所有 `scheduled` 和 `failed` 提醒，并逐条串行调用 Android `setAlarmClock` 再写回 SQLite。每条已有提醒都被无意义地重新注册，耗时随提醒数量线性增长，因此备忘录多时“正在加载提醒”明显停留。开机、系统日期/时间/时区变化已经由原生 `ReminderRescheduleReceiver` 读取 SharedPreferences 自动重排，普通进页无需重复注册。
- 常规 `reconcile()` 现在只处理没有 `reminder` 行的旧定时事项和 `failed` 重试；备份恢复 `BackupService.rescheduleAfterRestore` 以及用户从权限设置返回后显式传入 `{ includeScheduled: true }`，只在这两种原生日志可能丢失的场景重建 `scheduled` 任务。`NativeReminderPlugin.rescheduleStored` 还会在原生冷启动时把修复调用投递到后台，用于 Android 强制停止清除 AlarmManager 但保留 SharedPreferences 的情况，WebView 首屏不等待它。`tests/reminder.spec.ts` 新增用例验证常规补偿对已注册任务零调用，而恢复模式会调用一次，原失败重试与缺行补齐用例继续通过。
- `AlarmView` 现在只先同步真实触发回传，再并行读取闹钟设置、卡片、提醒历史和权限状态，立即关闭加载态展示列表；缺失/失败补偿改为单飞的后台任务，完成后只在确有补齐时刷新列表，失败则以页内提示呈现。`permissionState()` 的五项原生查询也由串行改为并发。展示顺序和提醒数据不变，不新增数据库迁移。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、136 个用例、Vite 生产构建与 Capacitor 同步通过；真机上大量提醒时首屏速度、后台补齐与闹钟实际触发由用户验收。

### 备份与恢复内新增“重置与初始化”

- 设置仍只保留“备份与恢复”一个入口，在其底部新增 `InitializationPanel`“重置与初始化”区域，分为“配置初始化”和“数据初始化”两张卡片。点击后不会立即执行：先进入 5 秒倒计时，倒计时期间确认按钮禁用且可取消，归零后仍需再点一次对应的“确认配置初始化 / 确认数据初始化”；滚动无关、离开页面自动清理计时器，成功或失败结果均在页内显示。
- `DefaultInitializationService.initializeConfig` 清除全部 `app_settings`、模型列表及 Secure Storage 中的模型 API Key / WebDAV 密码，删除提示词版本并把自定义提示词、智能体模型绑定与高级模型参数恢复默认，再由 `ensureBuiltinAgents` 重建唯一的“备忘录智能体”。本地偏好写回默认主题、主题色、导航、头像、卡片与毛玻璃参数并保留已完成首次引导的状态；分类筛选回到“全部”，APP 图标切回默认“思维清单”。所有备忘录、便签、分类、会话消息、统计数据与已导出备份不受影响。
- `DefaultInitializationService.initializeData` 先逐个调用原生 `reminderBridge.cancel` 取消数据库中的系统闹钟；任意取消失败都会中止并保留全部数据，防止业务库已清空但系统闹钟仍残留。全部取消成功后在一个事务内按反向外键顺序清空 `DATA_TABLES` 的 11 张业务表，并清理原生已触发队列与分类筛选；配置、模型密钥、APP 图标、偏好与备份文件保持原样。初始化服务直接使用未包装的 SQLite 驱动，显式清空不会误标脏数据或触发自动备份。
- 备份页在初始化成功后同步刷新本地目录、WebDAV 状态和自动备份计划；配置初始化会重载 Pinia 偏好与助手模型能力，数据初始化会重置助手内存会话并刷新备忘录、便签、分类、提醒和统计的空列表。新增 `tests/initialization.spec.ts` 3 个集成用例，覆盖配置/密钥/图标/提示词重置但保留业务数据、全部业务表清空但保留配置与密钥，以及原生闹钟取消失败时数据零改动。
- `npm run typecheck`、Vitest 5 共 24 个测试文件、135 个用例、Vite 生产构建与 Capacitor 同步通过；5 秒倒计时按钮态、备份页底部卡片观感、真实 Android Secure Storage/APP 图标切换与系统闹钟取消由用户真机验收。

### 闹钟次数下拉避让底部工具栏

- `AlarmView` 展开次数下拉时读取触发按钮位置、底部导航顶边与视口高度：下方不足以容纳菜单且上方空间更大时添加 `.drop-up`，菜单改为从按钮上方展开；空间充足时仍保持原向下展开。窗口尺寸变化或列表滚动会立即收起菜单，避免位置变化后悬空。
- 展开态闹钟卡片层级由 `z-index:46` 调为 `29`，低于固定底部导航的 `30`；次数控件不再常驻 `42` 层级。下拉和点击遮罩只压在相邻闹钟卡片上，滚动中的次数按钮与展开卡片都不会盖住工具栏。
- 下拉白底、选项、锁定浅灰底、单卡次数保存与闹钟状态逻辑均未改动。`npm run typecheck`、Vitest 5 共 23 个测试文件、132 个用例、Vite 生产构建与 Capacitor 同步通过；底部卡片向上展开、工具栏避让及真机触控观感由用户验收。

### 自然语言识别保存复用操作结果卡片

- 新增 `MemoCreatedCardInput` 与 `buildMemoCreatedActionCard`，把新增备忘录结果卡的标题、正文、计划时间、实际提醒时间、提前/延后分钟数、提醒状态与警告收敛到同一构造入口；AI 对话创建和手动新增页的自然语言识别保存现在共用该入口，避免两处展示规则漂移。
- `MemoEditorView.save` 保存并注册提醒后，从回读的 `Memo` 与 `reminder.findByMemoId` 获取真实标题、内容、计划时间、偏移和提醒状态，再生成绿色新增结果卡；识别失败或提醒注册失败不会被伪装成成功卡。
- 手动自然语言保存会创建标题为 `自然语言识别：<备忘录标题>` 的会话：用户消息保留识别原话，助手消息正文保留纯文本回退，`metadata.assistantCard` 写入完整卡片；内存中的助手 store 同步写入同一条会话和两张消息，切到 AI 助手即可直接看到，重新载入历史时也会从数据库恢复卡片。
- `npm run typecheck`、Vitest 5 共 23 个测试文件、132 个用例、Vite 生产构建与 Capacitor 同步通过；共享卡片构造继续由现有 `tests/assistantCards.spec.ts` 的新增/修改/删除/确认撤回及元数据往返用例覆盖；真实 Android 真机上的保存后历史卡片观感由用户验收。

### 便签删除/详情、自然语言入口、提醒时间表达、统计精简与次数配色回调

- 便签恢复卡片内独立删除按钮：`NotesView` 移除 `.note-swipe-shell` 包装、左滑指针跟踪、吸附状态和红色底层删除按钮，卡片回归直接 `.note-row`；操作区顺序为置顶、完成、复制图标、删除图标。复制仍直接写剪贴板并toast；删除仍确认后软删除到已删除。删除 `src/utils/noteSwipe.ts` 及 `tests/reorderPreview.spec.ts` 的左滑阈值用例；`useLongPressReorder` 继续仅保留0.6秒拖动/四点手柄，不含2秒复制。
- 新增/编辑备忘录页的自然语言入口改为更醒目的蓝紫青渐变胶囊：白色加粗“识别自然语言”文案、白色线条聊天气泡图标置于半透明圆角图标块、渐变阴影与清晰按压/焦点反馈；仍保留一次点按识别并收起输入法。
- 提醒时间表达修正：`MemoEditorView` 新增 `reminderPreview`，开启提醒后明确分两行显示“计划时间”和“提醒时间”，提醒时间后面显示“提前 N 分钟 / 延后 N 分钟 / 到点提醒”。自然语言识别完成后状态栏直接播报例如“计划时间 12-28 10:30，提醒时间 12-28 10:00（提前 30 分钟）”；明确说出提前/延后提醒时，即使全局默认关闭提醒也自动开启，避免误以为设置的计划时间就是提醒时间。
- AI 回复卡片结构化补充：`AssistantActionCardItem` 新增 `remindBeforeMinutes/remindAfterMinutes`，`AssistantOperationService` 创建结果与 `ChatService` 修改结果均写入真实偏移。`AssistantActionCard` 对新增卡不再显示“添加时间”，而是展示计划时间、提醒时间和提前/延后胶囊；修改/删除卡仍保留修改/删除时间，有提醒时同样显示计划/提醒时间与偏移。`tests/assistantCards.spec.ts` 创建场景改为提前30分钟并断言计划18:00、提醒17:30及字段30，更新后仍保留。
- 独立统计页删除“已完成事项 / 未完成事项 / 新建便签”三组纵向明细及无用的 `.line-item` 样式，只保留顶部六项汇总卡与下方“模型请求次数”。
- 便签详情页移除 `max-width:390px` 时改为两列的媒体查询，四个操作按钮在窄屏也保持与备忘录相同的单排四列；编辑态仍为取消/保存两列。
- 闹钟次数选择保持白底触发按钮和白底选项；锁定按钮背景由 `#e5e7eb` 调浅为 `#f3f4f6`、边框调浅为 `rgba(17,24,39,.09)`，仍为黑字。显式选择与重排保持逻辑不变。
- `npm run typecheck`、Vitest 5 共 23 个测试文件、132 个用例、Vite 生产构建与 Capacitor 同步通过；真机渐变按钮观感、自然识别后双时间展示、AI卡片偏移、便签详情四按钮与浅灰次数状态由用户验收。

### 备份操作卡跟随复选、导出提示 3 秒收起与“手动 / 定时 / 自动”

- 折叠卡标题由“备份位置配置”统一改为“备份配置”，展开箭头移到摘要最左侧；默认以右向 chevron 表示可展开，点击 `<details>` 后旋转90°向下并展开本地目录/WebDAV表单，再次点击收起恢复向右。
- `BackupPanel` 下方两张操作卡改为严格跟随已保存的 `targets`：`automationTargets.local` 为真才显示本地导出/导入，`targets.webdav && webdavReady` 为真才显示 WebDAV 上传/列表恢复，两者都勾才同时出现；切换类型时读取该类型独立选择。未勾选任何位置时模式卡给出警告，下方不显示无关操作卡；手动或自动备份进行期间复选框暂禁切换。
- 模式按钮标题统一为“手动 / 定时 / 自动”；内部 `on_change` 模式保持兼容。选中“自动”时紧贴按钮行显示简短描述：配置备份为“每次修改配置后自动触发备份。”，数据备份为“每次内容改动自动触发备份。”；更详细的状态/失败结果仍在下方。自动结果标题同步由“改动触发备份”改为“自动备份完成/部分完成/失败”。
- 手动本地导出与 WebDAV 上传成功提示改为 3 秒后自动消失（`autoDismissFeedback(3000)`），不再长期占用页面；新提示会先清理上一计时器，离开页面也会清理。提示文案补全为“手动备份 · 配置/数据备份导出完成”和“手动备份 · WebDAV 备份完成”。
- 所有非成功且需关注的手动提示（失败、信息）右侧增加小“×”，点击 `dismissFeedback()` 立即清除并取消旧计时器；自动备份的失败/部分完成结果卡右上角同样有小“×”，调用 `DefaultBackupAutomationService.dismissResult(scope)` 清除该范围结果与错误并持久化、同时把 dirty 置为 false，阻止旧失败在轮询中反复弹出；保留 `lastAttemptAt` 以维持定时周期不被重置。
- `tests/backupScopes.spec.ts` 失败归因用例追加断言：清除失败结果后 outcome/failures/error/files 均清空、dirty=false，而 lastAttemptAt 保持不变。`npm run typecheck`、Vitest 5 共 23 个测试文件、133 个用例、生产构建与 Capacitor 同步通过；真实3秒收起、小×触控与复选切换显示由用户真机确认。

### 备份失败提示补充模式、目标与具体原因

- `BackupScopeRuntime` 新增结构化 `lastFailures[{target:'local'|'webdav'|'prepare',reason}]`、`lastOutcome:'success'|'partial'|'failed'`、`lastMode`、`lastInterval`，继续兼容保存旧版 `lastError`/状态数据；每次自动执行先保存本次计划快照，避免执行期间切换模式导致归因错误。
- 自动备份不再把所有错误拼成一条笼统文案：本地写入异常记录为“本地备份失败：<系统原因/权限提示>”；WebDAV配置缺失记录“WebDAV 尚未配置完整或未连通”；上传异常记录“WebDAV 备份失败：<HTTP/网络/认证原因>”；生成备份内容阶段异常归为“准备备份失败”。部分目标成功时保留实际成功的本地/远程文件名，`lastOutcome=partial`并列出失败目标；全部失败为 `failed`，改动模式继续保持 dirty 供后续重试。
- `BackupPanel` 自动结果标题改为按实际模式与结果生成，例如“每小时定时备份部分完成”“改动触发备份失败”“定时备份（每日）完成”；分别展示本地完成文件、WebDAV 完成文件和逐条失败：`本地备份失败：没有写入权限（EACCES）`、`WebDAV 备份失败：WebDAV 未连通：HTTP 503`。部分完成使用琥珀结果卡并同时保留绿色成功行与红色失败行，全部失败使用红色卡。旧状态没有结构化明细时继续显示 `lastError` 回退。
- 手动操作反馈同步明确上下文：本地导出异常显示“手动备份 · 本地备份失败”+具体原因+检查目录/存储写入权限/剩余空间；WebDAV备份异常显示“手动备份 · WebDAV 备份失败”+网络或认证原因+连通性与目录写入权限提示；恢复失败也标明“手动恢复 · 本地导入失败 / 读取 WebDAV 备份列表失败 / WebDAV 恢复失败”。
- `tests/backupScopes.spec.ts` 新增第10个备份用例：data选择本地+WebDAV定时每小时，令WebDAV返回HTTP503，断言 `partial`、mode=interval、interval=hourly、webdav失败明细保留、本地文件成功；config改动触发仅本地且保存抛出EACCES，断言 `failed`、mode=on_change、lastFailures本地权限原因、dirty继续为true。`npm run typecheck`、Vitest 5 共 23 个测试文件、133 个用例、生产构建与 Capacitor 同步通过；真实 Android 权限错误/网络错误文案与状态卡展示由用户真机确认。

### 备份中心紧凑布局、扁平模式按钮与备份位置复选

- `BackupCenterPanel` 进一步按使用频率排序：进入后先是默认收起的“备份配置”（本地目录与 WebDAV），移除多余步骤标题和当前类型大标签，下面直接是横向的配置备份/数据备份类型切换。折叠摘要的 WebDAV 状态不再只看是否填过配置，而是显示“未配置 / 检测中 / 已连接 / 未连通”；进入页面、保存配置或恢复配置后调用真实 `testConnection`，只有连接成功才向模式区提供可选的 WebDAV 目标；旧检测结果用 token 丢弃，避免慢请求覆盖新状态。
- `BackupPanel` 将三种模式从高78px、带 Emoji 和说明文字的竖向卡片改为39px高的三段扁平行内按钮：手动、间隔、改动触发，使用单色线框 SVG 扁平图标与文字；仍保留选中高亮、按压反馈与模式状态说明。间隔模式继续显示每小时/每日/每周胶囊。模式卡移到最后方说明与手动导出反馈之前，页面更紧凑。
- `BackupPlan` 新增每范围独立持久化的 `targets: {local, webdav}`，默认本地开启、WebDAV关闭，旧计划缺字段时兼容回退。模式下方新增“备份位置”两列复选按钮：本地备份始终可选；WebDAV 备份仅在 `webdavState=connected` 时可选。未配置、检测中、未连通时复选按钮灰显、`aria-disabled=true`、不改变选择；点击会显示具体原因与展开备份配置/检查网络的引导。
- 自动备份执行改为严格按勾选目标分发：只勾本地则仅写本地；只勾 WebDAV 则只上传；两个都勾则两个都写；都未勾时自动模式明确显示不执行且 `isBackupDue` 返回 false，避免无意义循环。若一个目标成功另一个失败，保留成功文件和 `lastSuccessAt`、记录失败原因；全部失败时改动模式继续保持 dirty 供后续重试。`lastLocalFile/lastRemoteFile` 仅记录实际执行的目标。
- `tests/backupScopes.spec.ts` 扩展配置间隔测试，明确选择“本地 + WebDAV”并断言两次 config 运行均上传、data 仅选本地时 uploads 不增加；默认计划与 normalized plan 增加 targets 断言。`npm run typecheck`、Vitest 5 共 23 个测试文件、132 个用例、生产构建与 Capacitor 同步通过；真实 WebDAV 连接状态、灰显复选框点击提示、扁平卡片触控及真机自动备份由用户验收。

### 备份位置折叠与配置/数据三种自动备份模式

- `BackupCenterPanel` 将原先优先展开的“本地备份目录 + WebDAV 配置”合并进默认收起的原生 `<details>` 毛玻璃折叠卡，摘要直接显示当前本地目录和 WebDAV 已配置/未配置状态；展开后才显示本地目录输入、保存/恢复默认及 WebDAV 表单。进入备份恢复页面首先看到配置备份/数据备份两个类型及当前模式与手动/自动操作。
- 新增 `DefaultBackupAutomationService`，`backup.automation.v1` 分别保存 `config` 与 `data` 的 `{mode, interval}`，默认均为 `manual`/`daily`；`backup.automation.state.v1` 保存两个范围各自的上次尝试/成功时间、触发方式、本地/远程文件名、失败原因与待处理改动，不进入普通配置备份内容。三种模式：手动不自动执行；间隔可选 `hourly/daily/weekly`（固定1小时/24小时/7天），设置或切换间隔时以当前时间作为新周期起点；改动触发监听实际提交并 2.5 秒去抖。
- `BackupChangeDriver` 包装正式运行的 SQLite 驱动，按 `INSERT/UPDATE/DELETE` 的实际 `changes > 0` 跟踪业务数据表形成 `data` 改动信号，对写入 `CONFIG_SETTING_KEYS` 的 `app_settings`（本地目录、闹钟、模型/提示词/语音/分类权重等）形成 `config` 信号；自动备份自身计划与状态键、SELECT、备份导出不会触发循环。偏好设置 `persist()` 与 APP 图标实际变化派发 `aimemo:config-changed`，覆盖 localStorage 外观/头像/图标配置。配置恢复后重新读取自动化计划。
- 应用 bootstrap 以 `{trackBackupChanges:true}` 创建 Services 并启动自动备份服务：30 秒轮询补做定时到期，输入框/配置改动事件去抖 2.5 秒，`appStateChange` 回前台和 `visibilitychange` 可见时立即补做。JS 调度只在 APP 进程运行或回到前台时执行，不宣称后台常驻；关闭期间的待处理改动与错过间隔会在下次启动/回前台处理。自动导出固定为未加密分域 JSON，始终写本地目录；WebDAV 地址、用户名、密码完整时同步上传，远程失败保留本地成功结果并记录部分失败原因。
- `BackupPanel` 每个范围顶部新增模式卡：手动/间隔/改动触发三选一，间隔模式下出现每小时/每日/每周胶囊；显示当前状态、下次预计时间、待处理/执行中、上次成功时间及本地/WebDAV 文件名或失败原因。原有手动本地导出/加密、导入及 WebDAV 上传/列表选择恢复保留，可在任何模式下继续使用。
- `tests/backupScopes.spec.ts` 新增两个集成用例：验证 config/data 间隔互不影响、每小时/每日/每周到期边界、自动本地写入、WebDAV已配置时同步上传、重复 tick 不重复执行；验证真实配置/便签写入只在改动触发模式标脏并执行、manual 不自动执行。`npm run typecheck`、Vitest 5 共 23 个测试文件、132 个用例、生产构建与 Capacitor 同步通过；真实 Android 后台/回前台补做、Downloads 文件写入与 WebDAV 账号上传由用户真机验收。

### 便签卡片复制按钮、左滑删除与移除 2 秒复制手势

- 便签卡片操作区最右侧由红色删除图标改为蓝色复制图标，点击调用现有 `copyNote`：复制正文（空正文回退标题）、震动并显示“已复制便签内容”轻提示，不会打开详情。原先按住 2 秒弹出的复制按钮层、`copyCandidate`、相关模板/CSS 及 `useLongPressReorder` 的 `copyDelay/onLongPressCopy` 分支全部移除；长按手势仅保留 0.6 秒进入拖动排序与四点手柄即时拖动。
- 删除改为卡片左滑露出红色“删除”按钮：`NotesView` 用 `.note-swipe-shell` 包裹卡片与底层按钮，卡片横向 `translate3d` 实时跟随手指，最大露出 `82px`；松手位移超过阈值 `42%` 保持打开，否则吸附关闭。红按钮在未露出时为透明且不可聚焦/点击、不透过半透明毛玻璃卡片泛红；露出后显示红底白字，点击仍走原有确认并软删除到“已删除”，可恢复。
- 新增纯函数 `src/utils/noteSwipe.ts`：`noteSwipeOffset` 将位移夹在 `[-82, 0]`，`shouldOpenNoteSwipe` 决定吸附方向。手势按主方向区分：横向位移占优才进入左滑并 `preventDefault`，纵向占优立即退出滑动以保留原生滚动；600ms 长按成立进入拖动时关闭并取消滑动，纵向拖动/四点手柄不受影响。已打开卡片可向右滑回关闭，也可点卡片/其他区域/返回键关闭；只有一个卡片处于打开状态。
- `.note-swipe-shell` 使用 `overflow-x: clip; overflow-y: visible`，避免旧 `overflow:hidden` 裁掉纵向拖动和卡片放大；拖动中的 shell 提升层级并临时横向可见。复制/置顶/完成/删除、列表刷新移除该便签时都会关闭滑动状态，卸载清理 window/document 监听与延时器。
- 新建便签弹层底部按钮同步参考 `MemoEditorView`：原 `.modal-actions/.modal-button` 改为独立的 `.note-form-actions/.note-form-button`，避免命中全局弹窗按钮样式；取消与保存统一 `min-width:88px`、`padding:11px 18px`、`border-radius:15px`、`font-size:13px`、`font-weight:650`、10px 间距，取消为描边毛玻璃次按钮、保存为主题主色按钮并带相同阴影，保存文案统一为“保存”。
- `tests/reorderPreview.spec.ts` 新增左滑边界/吸附阈值用例，覆盖向右回弹、夹紧、部分回滑和非法位移；`npm run typecheck`、Vitest 5 共 23 个测试文件、130 个用例、生产构建与 Capacitor 同步通过。Android WebView 横向手势与 `pan-y` 滚动竞争、红按钮露出触控和复制反馈由用户真机确认。

### 闹钟次数下拉配色回调与 App 自动递增版本

- 按用户最新视觉要求调整 `AlarmView` 次数控件，覆盖此前短暂使用的蓝色锁定态：未手动选择时保持白底跟随全局；点击下拉展开时，原来的次数触发按钮加 `.open` 强制白底黑字，下方 `.alarm-ring-menu` 与所有 `.alarm-ring-option`（含当前选中项）也统一为白底黑字，不再使用蓝紫渐变或深色渐变菜单。选择次数收起后显式 `ringCount=1/3` 的 `.alarm-count-select.locked` 显示为灰底 `#e5e7eb`、黑字 `#111827` 与浅灰边框；重新展开又回白底，收起继续灰底黑字。深色主题的下拉本体同样按要求白底黑字，确保选中值清晰。
- 持久化逻辑保持上一轮修复：`chooseRingCount` 只在已有显式值等于所选值时跳过，NULL 卡片即使选择与全局默认相同也会写显式值并重排；修改失败仍回读真实状态，不显示假锁定。无需数据库迁移，`tests/reminder.spec.ts` 的显式固定/重排断言继续通过。
- 应用版本从静态 `0.1.0 / Android 1.0` 改为流行 CI 递增模式：`package.json` 与锁文件基础版本统一为 `1.0.0`；新增 `scripts/appVersion.mjs` 读取基础主/次版本及 GitHub 自动提供的 `GITHUB_RUN_NUMBER`、`GITHUB_RUN_ATTEMPT`，生成 `versionName=主.次.<run_number>`（重跑追加 `.<run_attempt>`）及单调递增的 `versionCode=run_number*1000+run_attempt`，并写入 `GITHUB_ENV` 和 Actions 步骤摘要。首轮及重跑 versionCode 均大于旧版1且严格递增，支持覆盖安装。
- `.github/workflows/android-build.yml` 在安装 Node 后执行 `node scripts/appVersion.mjs`；`android/app/build.gradle` 从 `APP_VERSION_CODE`/`APP_VERSION_NAME` 注入 defaultConfig，本地未注入时回退 `1 / 1.0.0`。Artifact 名改为 `ai-memo-v<versionName>-build<versionCode>`，构建日志直接显示本次版本。版本计算不依赖 GitHub API、不写回仓库、不需要新增权限或 Secrets。
- 新增 `scripts/appVersion.mjs` 与类型声明，`tests/appVersion.spec.ts` 验证首次运行、后续运行、同 run 重跑、下一 run、基础版本变更及非法参数；本地以 `GITHUB_RUN_NUMBER=42` 运行脚本实测输出 `1.0.42 (versionCode 42001)` 并正确写入环境变量与摘要。`npm run typecheck`、Vitest 5 共 23 个测试文件、129 个用例、生产构建与 Capacitor 同步通过；真实 GitHub Actions 递增构建与 APK 覆盖安装由推送后的 Runner/用户真机确认。

### AI 助手输入法弹出时自动贴住最新聊天内容

- `AssistantView.vue` 不再只依赖 `100dvh` 与隐藏底栏：新增 `assistantViewportHeight`，根节点内联高度绑定 `window.visualViewport.height`（无 visualViewport 时回退 `window.innerHeight`），监听 `visualViewport.resize` 与 `window.resize`。输入法弹出使可视高度缩小时，助手页、`chat-stream` 和底部输入条一起伸缩到键盘上沿，输入框落在输入法上方，聊天内容不再被覆盖。
- 输入框 `focus` 时标记 `composerFocused`，立即以及 90/220/360ms 多个键盘动画时点重新执行 `nextTick → requestAnimationFrame → scrollToLatest('auto')`，确保 Android WebView 分步更新可视高度后仍停在聊天最底部；每个视口 resize 后在下一帧再贴底。输入框失焦清理延迟任务并同步恢复高度；页面卸载移除监听和 RAF，不遗留定时器。
- 强制贴底仅发生在输入框聚焦/键盘弹出或键盘动画改变可视高度的阶段；键盘稳定后用户仍可手动上滑查看历史。发送仍会收起键盘，消息新增/流式内容/历史切换继续沿用原有自动底部跟随。无数据库或模型协议改动，无迁移；类型检查、22 个测试文件 128 个用例、生产构建与 Capacitor 同步通过，具体机型输入法动画与卡片/历史可见范围由用户真机验收。

### AI 助手发送文字一次点击提交

- `AssistantView.vue` 的发送按钮补齐与备忘录自然语言输入相同的一次点按处理：输入框增加 `composerInputRef`；发送按钮在 `pointerdown` 且 `canSend` 为真时阻止默认焦点转移并立即调用 `send()`。`send()` 在清空草稿、保存用户消息及调用模型前主动 blur 输入框和当前焦点，因此同一次触摸即完成“发送消息 + 收起输入法”，后续合成 click 因草稿已清空而幂等。
- 键盘回车/发送键继续调用同一 `send()` 并收起输入法；流式回复期间按钮仍显示“停止”并由 `onSendClick` 调用 `store.stop()`，`onSendPointerDown` 不会拦截停止操作；空草稿、语音处理中或不可发送状态保持原行为。
- 不改发送内容、会话持久化、模型请求、语音输入或消息卡片逻辑，无数据库迁移。类型检查、22 个测试文件 128 个用例、生产构建与 Capacitor 同步通过；Android WebView 首次点按、输入法收起和停止按钮触控由用户真机确认。

### 闹钟响铃次数单卡锁定反馈

- 闹钟卡片次数下拉默认继续使用原白底与下拉箭头，`reminder.ring_count IS NULL` 时跟随全局默认；用户打开下拉点选“一次”或“三次”后，该卡写入显式 1/3，次数按钮切换为与右侧“待提醒”状态相同的蓝底/蓝字/浅蓝描边，表示这张卡片已锁定单卡设置，不随全局默认改变。再次打开下拉仍保留锁定态，选择另一项后更新显式值并保持锁定；已显式选择相同值时不重复写库。
- 修正一个边界：原先选中的次数若刚好等于全局默认会被前端相等判断直接跳过，数据库仍为 NULL，无法体现“我选过了”。现在仅在 `item.ringCount === value`（已有显式固定值）时跳过；显式值为空时即使数值等于全局默认也调用 `setRingCount` 持久化并重排，从而立即进入蓝色锁定态。失败仍回读真实卡片状态，不会假装锁定。
- 无需数据库迁移；`tests/reminder.spec.ts` 在单卡次数保持用例中补充断言：全局默认三次时对 NULL 卡片主动选择三次会写为显式 3 并重排原生；既有普通重排、`reconfigureScheduled`、重启与备份恢复保持显式值的回归继续通过。

### 自然语言一次点击识别与便签记录批量管理

- 备忘录新增/编辑页的“识别自然语言”输入条修复移动端首次点击只收起输入法的问题：识别按钮改为在 `pointerdown` 阶段提交并阻止默认焦点转移，`submit()` 主动 blur 输入框及当前焦点后再关闭输入条并发出识别请求；后续合成 click/键盘提交因文本已清空而幂等。点击识别、鼠标点击或键盘完成均可一次完成“收起输入法 + 开始识别”，点输入条外取消/丢弃未提交文字的原行为保持。
- 便签“便签记录”浮层缩小为与闹钟记录一致的宽度比例：`width: min(76vw, 320px)`、顶部 `safe-top + 14px`、左侧起点及圆角阴影同闹钟。圆角也仍保持左侧贴边右侧圆角的抽屉形式。
- 便签记录分组标题改为“圆点 + 已完成/已删除 + 紧邻数量”，不再把数量推到最右侧；原统计位置改放操作：已完成标题右侧为危险色“清空已完成”，已删除标题右侧为“批量操作”。进入批量状态后已完成分组暂时收起，已删除标题右侧变为“全选/取消全选”“删除（N）”“完成”，分类条与关闭/返回在批量处理时防止误退出，点“完成”或返回先退出批量态。
- 已删除便签批量态下每行左侧显示选择框、右侧恢复按钮隐藏，点击整行/空格/回车切换选择，选中行使用蓝紫描边和底色；`全选`只作用于当前分类与搜索筛选下可见的已删除便签。删除（N）经危险确认后调用新增的 `DefaultQuickNoteService.purgeDeleted(ids)`，SQL 仅删除 `deleted_at IS NOT NULL` 且 ID 命中的便签，普通便签、已完成但未删除及未选中记录不受影响。清空已完成仍是软删除进已删除，可恢复也可再由批量操作永久删除。

### 识别与便签批量验证

- `npm run typecheck` 通过；Vitest 5 共 22 个测试文件、128 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- `tests/historyCleanup.spec.ts` 新增用例验证 `purgeDeleted` 只永久删除选中的软删除便签，混入普通便签或不存在 ID 时不会被误删，未选中已删除便签继续保留，空列表返回 0。首次点按即识别依赖 Android WebView 的 pointer/焦点事件，已通过类型检查、构建与代码路径核对，最终单次点按及键盘收起由用户真机确认；窄抽屉中标题操作与批量选择触控同样由真机确认。

### AI 助手操作结果卡片与确认/撤销

- 智能体协议、提示词和业务执行流程保持不变；仅在 APP 完成写入并回读校验后，把已经确认的结果额外整理为 `AssistantActionCard`，模型不能生成或覆盖卡片字段。新增备忘录/便签显示绿色“新增”，修改备忘录显示黄色“已修改”，删除显示红色“已删除”；重复添加不冒充新增，显示中性“已存在”。普通问答、候选追问、失败与取消仍使用原聊天气泡。
- 新增 `AssistantActionCard.vue` 固定结果卡：标题黑色粗体、正文有值才显示、修改项逐条列出；新增显示添加时间与计划/提醒时间，修改显示实际修改时间、当前计划/提醒状态与改动字段，删除显示删除时间。批量删除汇总为一张卡片并按条展示，部分失败通过提示行如实说明。气泡原“撤回本次修改”单按钮移除，黄色修改卡底部在待处理时显示绿色“确认”和黄色“撤销”。
- “确认”只把原消息的卡片状态记为 `confirmed` 并持久化，不写业务数据、不调用模型；点“撤销”仍发送原撤回意图并走现有 `revertLatestUpdate` 回滚与回读校验，成功后把原修改卡更新为“已撤回”并持久化；输入自然语言撤回成功也会更新原卡片。只有当前会话最近一次仍有效的修改卡显示操作按钮；旧版没有元数据的消息继续按纯文字气泡显示。
- 迁移 v15 给 `ai_messages` 增加可空 `metadata` 列，仅保存助手消息的展示卡片与确认/撤回状态，不进入模型上下文；数据备份元数据 `db_version` 更新为 15，旧备份缺少该列时按普通消息恢复。

### 助手结果卡片验证

- `npm run typecheck` 通过；Vitest 5 共 22 个测试文件、127 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- `tests/assistantCards.spec.ts` 新增 3 个用例：卡片序列化/旧消息与损坏元数据回退；模拟模型验证新增备忘录、新增便签、重复添加、修改、自然语言撤回和删除均由实际回读数据生成对应卡片，模型不决定展示字段；验证确认与已撤回状态回写原消息、重新读取保持且普通文字完全不变。`tests/database.spec.ts` 新增 v15 nullable `metadata` 验证。
- 卡片浅色/深色观感、窄屏排版、绿色确认/黄色撤销按压反馈以及历史切换后的保持由用户真机验收；未在本地运行 Gradle/Android 构建。

### 便签分类、左上角记录、重启与恢复

- 迁移 v14 给 `quick_notes` 增加可空 `category_id` 外键（`REFERENCES category(id) ON DELETE SET NULL`）及索引；旧便签保持未分类。`DefaultQuickNoteService` 的新建/更新支持可选分类，编辑可清除或换分类；`DefaultCategoryService.remove` 在转移分类时同步迁移便签，转为未分类时同步置空。数据备份导出的 `db_version` 更新为 14，旧备份缺少该列时恢复为未分类。
- 便签页左上角入口改为便签图标，点击打开“便签记录”浮层：按“已完成”“已删除”分组，条目使用紧凑细长行；顶部提供“全部 / 各分类 / 未分类”横向分类筛选，并继续响应搜索词。点击已完成条目可进入详情，也可点**重启**回到普通便签或删除；已删除条目提供**恢复**，清除 `deleted_at` 并保留原 `archived_at`，所以普通便签回普通列表、已完成便签回已完成。面板右下角“清空已完成”会把全部已完成便签软删除到“已删除”，仍可逐条恢复。
- 新建便签弹层和便签详情编辑新增统一 `GlassOptionPicker` 分类选择；普通卡片正文行显示分类 Emoji/名称，详情徽章显示归属分类。删除确认文案改为说明可从左上角便签图标的“已删除”中恢复。

### 便签记录验证

- `npm run typecheck` 通过；Vitest 5 共 21 个测试文件、123 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- `tests/database.spec.ts` 新增 v14 nullable `quick_notes.category_id` 及删除分类自动置空验证；`tests/historyCleanup.spec.ts` 新增用例验证便签归类、改分类、分类转移/删除同步便签、软删除列表、普通便签恢复、已完成便签恢复及不可重复恢复；`tests/backupScopes.spec.ts` 扩展数据备份断言便签分类随 `category_id` 导出并恢复。
- 左上角图标、分类条横滑、已完成“重启”、已删除“恢复”、新建/编辑分类选择器和真机触控观感由用户验收；未在本地运行 Gradle/Android 构建。

### 闹钟卡片响铃次数下拉、状态与左上角综合记录

- 迁移 v13 给 `reminder` 增加可空 `ring_count`（CHECK NULL/1/3）。NULL 表示继续跟随全局 `ringMode`；用户从卡片前置小箭头的“一次/三次”下拉选择后写显式1/3并立即按同一触发时间重排原生闹钟；到点待确认/已关闭/已提醒卡片只保存偏好不重新激活。`reconcile`、普通重新排程、`reconfigureScheduled`、重启与备份恢复均优先保持单卡显式值。
- 闹钟卡片右侧改为同款胶囊：带下拉箭头的“一次/三次”在前，状态在后。已提醒红、已关闭黑（深色用深黑底浅字）、待提醒蓝、待确认琥珀、未注册危险色；重复规则移到底部时间行，不再与响铃次数混用。
- 不把“已过期”作为正式闹钟状态：正常开启且权限完整时，到点由原生闹钟触发并回传后进入已提醒。若 `scheduled` 的 `remind_at` 已到但原生尚未回传，只显示“待确认”，表示已到点但尚无真实响铃证据；连续三次处于间隔中时也保持待确认。原“已过期”误标逻辑移除。
- 左上角入口从单一“已提醒”扩大为“闹钟记录”，分组为已提醒（真实 `reminder_fires`，保留单条删除/清空已提醒）、已关闭（cancelled）、待确认（到点未回传的 scheduled）、未注册（failed）。主页每2.5秒静默同步原生 triggered 队列、更新 `alarmNow` 并重读卡片与历史；待确认在原生回传后自动转已提醒。

### 闹钟次数/状态验证

- `npm run typecheck` 通过；Vitest 5 共 21 个测试文件、121 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- `tests/database.spec.ts` 新增 v13 nullable ring_count 列验证；`tests/reminder.spec.ts` 新增两组用例：全局three下新卡NULL跟随、单卡改一次后显式保存且重排仍保持；`listCards`覆盖待提醒/已提醒/已关闭/到点待确认scheduled并排除completed/deleted，已关闭卡改次数只更新偏好。
- 下拉菜单布局、红/黑/蓝/琥珀状态、待确认自动转已提醒与左上角四分组在浅色/深色和真机触控下由用户验收。

### 备忘录详情可改时间与自绘分类/时间选择器

- 备忘录详情页“计划执行时间”由只读文本改为紧凑型时间选择按钮。用户可直接修改或清除时间；更新 `scheduled_at/timezone` 后同步刷新详情。原提醒为 `scheduled` 时按现有提前/延后偏移与重复规则重排原生提醒；清除时间或计算后触发时刻已过则取消旧闹钟，并在后者明确提示计划时间已更新但原闹钟已关闭。原本未开启提醒时仅改时间，不自动开启。
- 新增 `GlassDateTimePicker.vue`：毛玻璃日历+时间面板，不再打开 Android 原生 datetime 选择器。包含固定6周月历（周一为首列）、上下月、相邻月日期可点、今天/明天/后天、小时与分钟加减（跨日自动进位）、:00/:15/:30/:45 分钟快捷档、当前选择摘要、取消/确定/清除；Teleport 到 body 并使用统一玻璃渐变、层级与返回键处理。
- 新增 `GlassOptionPicker.vue`：通用毛玻璃选项面板，含图标、标题、说明、当前勾选与自动滚动到当前项；新增/编辑页的分类、优先级和重复规则原生 `<select>` 全部替换，分类选项保留 Emoji/描述/停用说明，优先级以普通/重要/紧急三档卡片选择，重复规则以不重复/每天/每周/每月卡片选择。
- 新增 `src/utils/localDateTimePicker.ts` 纯函数负责本地时间字符串双向转换、6×7月历生成、中文日期格式化与步进；不经过 UTC，避免时区导致日期偏移。

### 自绘选择器验证

- `npm run typecheck` 通过；Vitest 5 共 21 个测试文件、118 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增 `tests/localDateTimePicker.spec.ts` 4用例覆盖本地 datetime-local 往返、空值回退、中文日期显示、周一首42格月历/相邻月/今天标记、小时与分钟环绕计算；详情时间修改的提醒重排沿用现有 ReminderService/reconcile 测试边界。
- 日历/选项面板在浅色/深色、窄屏/横屏、滚动列表与触摸精度由用户真机确认；详情修改时间后现有闹钟重排、清除/过去时间取消及提示由用户真机验收。

### 修复卡片主体长按拖动与便签长按复制按钮

- 根因：四点手柄使用 `touch-action:none`，所以按下即可拖动；卡片主体仍是 `touch-action:pan-y`，Android WebView 在按住后首次移动时会先把 Pointer 序列判为滚动并发送 `pointercancel`，导致 0.6 秒拖动只在部分设备/鼠标场景有效。
- `useLongPressReorder` 在主体长按 600ms 成立时立即对当前卡片 `setPointerCapture`，并新增 window 级被动/非被动分离的原生 Touch 监听：`touchstart` 记录触点，`touchmove {passive:false}` 仅在 `drag-ready` 或真正拖动时 `preventDefault`，在浏览器开始滚动前接管手势；长按前移动超过阈值仍不阻止原生滚动。`touchend/touchcancel` 与 Pointer 事件共用幂等结束逻辑。
- 备忘录与便签主体统一为：按住 0.6 秒进入可拖动 → 移动即跟随手指、其他卡片实时让位 → 松手乐观重排并持久化；四点手柄仍按下立即拖动。
- 便签长按静止到 2 秒不再自动复制，改为弹出蓝紫渐变“复制便签内容”操作按钮并轻震动；用户点击按钮才调用剪贴板，复制后显示 toast。点空白处或返回键关闭按钮；开始移动拖动会取消2秒按钮计时，不触发详情跳转。

### 长按拖动修复验证

- `npm run typecheck` 通过；Vitest 5 共 20 个测试文件、114 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 动态让位纯函数与全部既有业务回归保持通过；原生 Touch 手势时序、Android WebView pointer-capture 与 `touchmove.preventDefault` 必须由用户真机确认：应分别测试卡片主体静止0.6秒后移动、0.6秒前直接上下滑滚动、四点立即拖，以及便签静止2秒出现复制按钮后点击复制。

### 输入法贴底空白修复与新增/编辑弹层视觉统一

- 修复“底栏已隐藏但输入框与键盘间仍有大段空白”：根因是仅对底栏做透明位移，页面仍引用完整 `--nav-clearance`（含底部导航高度+偏移+安全区）。`useKeyboardVisibility` 现在在键盘态同步切换 `<html class="keyboard-open">`；全局覆盖 `--safe-bottom:0`、`--nav-clearance:10px`、`--fab-bottom:10px`，AI助手及编辑页底部只留 10px 呼吸间距，失焦/键盘收起恢复原值。
- 新建便签弹层按备忘录新增页重做：蓝紫青主题渐变高不透明毛玻璃容器、便签图标与标题/说明、独立圆角字段卡、玻璃输入/文本域、必填标识、右上关闭及统一“取消/保存便签”蓝灰胶囊按钮；替换原来朴素的直接表单。
- 全局 `.modal-card/.glass-modal/.icon-picker-dialog/.glass-confirm-card/.onboarding-card/.backup-picker` 统一为带主题色的 98.5% 不透明渐变毛玻璃（深色同样处理），不再透明看穿或退回纯白底；新增/编辑弹层统一24px圆角、柔和浮起阴影、19px标题与蓝主/灰次/红危险按钮，字段保持玻璃输入与焦点描边。
- 配置新增项同步参照备忘录：分类新增/编辑与删除、分类图标选择、模型添加/编辑的按钮统一14px圆角/加粗/主按钮蓝色阴影；模型厂商选择卡从近纯白改为主题 `--control-bg` 毛玻璃，选中态继续蓝色描边与淡蓝底，深色主题不再突兀。

### 输入法与弹层统一验证

- `npm run typecheck` 通过；Vitest 5 共 20 个测试文件、114 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 本轮为 CSS/模板视觉与输入法视口变量调整，既有自动化全部回归通过；键盘空白是否完全贴合（不同厂商输入法/安全区）、便签新增、分类/模型/确认/备份等弹层观感与按压动画需用户真机最终确认。

### 统一备份与恢复中心、可配置本地备份目录

- 设置列表将原“WebDAV 配置”“配置备份与恢复”“数据备份与恢复”三个入口合并为一个“备份与恢复”，APP 图标仍保持倒数第三项。旧路由参数 `webdav/config-backup/data-backup` 自动映射到统一入口并按需选择备份页签。
- 新 `BackupCenterPanel` 按两步组织：第一步统一配置本地备份目录与 WebDAV，第二步通过“配置备份与恢复 / 数据备份与恢复”双页签进入对应本地/云端操作。WebDAV 保存后立即更新下方备份区域的可用状态；配置恢复后同时刷新本地目录、WebDAV 状态与外观偏好。
- 新增 `backup.local_directory` 配置，默认 `AI-Memo`；支持 Downloads 下 1～6 级普通子目录，规范化反斜杠/重复斜杠，拒绝空值、`.`/`..`、盘符/非法文件名字符及超过80字符，并提供“恢复默认”。该配置属于配置备份白名单，配置恢复可还原。
- `LocalBackupPlugin` 接收配置目录：Android10+ 写到 `Download/<配置目录>/`，旧系统写应用 Documents 下同名子目录；成功结果继续显示实际路径/文件名。浏览器回退路径改为“浏览器默认下载目录/<配置目录>/filename”。

### 统一备份中心验证

- `npm run typecheck` 通过；Vitest 5 共 20 个测试文件、114 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- `tests/backupScopes.spec.ts` 增至7用例，追加默认目录 `AI-Memo`、反斜杠/重复斜杠规范化、非法空目录与 `../outside` 拒绝，并验证配置备份/恢复会保留并还原自定义本地目录。
- 统一设置页布局、移动端目录输入/保存反馈、Android各版本实际目录与自定义子目录写入由用户真机确认；OkHttp/MediaStore Java 插件仍需 GitHub Actions 编译。

### 配置/数据分区备份、本地导出与 WebDAV 原生重构

- 参考 NaviX 修正 WebDAV 根因：此前 WebView `fetch` 易受 CORS、Basic Auth 编码、目录未创建及私有 XML 命名空间影响，且 `webdav.config` 把密码明文写在普通 app_settings。新增 `WebDavPlugin`（OkHttp 4.12），支持 UTF-8 Basic Auth、PROPFIND Depth0/1、404 时 MKCOL、PUT/GET/DELETE/MOVE 与最后修改时间属性；`parseWebDavFileNames` 兼容 `D:/d:/lp1:` 任意前缀、绝对/相对 href、实体和 URL 编码。
- WebDAV 密码读取旧配置时静默迁移到 `SecureStorage('webdav.password')` 并覆写脱敏元数据；`setConfig` 只保存地址/用户名/目录/自动开关，空密码会移除旧密钥。旧全量导出也会剥离明文密码。浏览器环境保留 fetch 回退，Android 真机使用原生网络客户端。
- 备份拆为两个独立设置入口：**配置备份与恢复**导出 `aimemo.preferences.v2`（主题、主题色、玻璃参数、导航排序/隐藏、头像、分类排序/隐藏）、APP 图标及白名单 app_settings（闹钟、自定义 Emoji、语音、分类权重、手动排序、远程提示词开关、脱敏 WebDAV 元数据）；**数据备份与恢复**仅导出分类、备忘录、提醒/真实历史、便签、AI 对话/消息、操作账本等业务表。恢复严格隔离，不互相覆盖，也不导出 API Key/WebDAV 密码。
- 新格式 `aimemo-config`/`aimemo-data` v1 均带 SHA-256；可选至少6位密码用 PBKDF2-AES-256-GCM 加密，自动识别加密包装并阻止在错误备份入口导入。旧 `format_version=1` 全量备份仍可在数据备份本地导入中兼容恢复。数据恢复在单事务替换业务表，恢复后取消旧原生闹钟、重排恢复的有效提醒；配置恢复后实时重载偏好和原生桌面图标。
- 文件名为 `ai-memo-config-YYYYMMDD-HHmmss.json` / `ai-memo-data-YYYYMMDD-HHmmss.json`，加密追加 `-encrypted`。界面常驻轻量显示文件名格式；本地导出成功显示实际文件名和路径。Android10+ `LocalBackupPlugin` 通过 MediaStore 写入公共 `Download/AI-Memo/`，旧系统写应用 Documents，浏览器回退标准下载；本地导入选择 JSON 后自动识别 scope 与加密。
- 备份面板重新设计为毛玻璃卡片：配置/数据各自拥有本地导出导入和 WebDAV 区域；WebDAV 备份成功显示文件名与远程位置；WebDAV 恢复先拉取同 scope 的备份列表，从底部弹出可选择列表，点选具体文件后才确认下载/校验/恢复，加密文件要求输入密码。WebDAV 地址配置改为独立玻璃表单，保留测试连接并可在测试/首次上传时创建远程目录。

### 备份/WebDAV 验证

- `npm run typecheck` 通过；Vitest 5 共 20 个测试文件、113 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增 `tests/backupScopes.spec.ts` 6 个用例：配置恢复保留业务备忘录并还原头像/主题/图标/设置且备份不含 WebDAV 密码；数据恢复还原备忘录/便签/分类且不覆盖当前 alarm 设置；加密 scope 的错误密码/缺失密码与跨入口导入拒绝；旧明文 WebDAV 密码迁移；文件名时间戳/加密后缀解析；多命名空间 PROPFIND XML 解析。原旧全量备份与加密回归保持通过。
- 当前环境没有 JDK/Android SDK；新增 OkHttp 依赖、`WebDavPlugin`、`LocalBackupPlugin`、公开下载 MediaStore 路径只做静态检查，由 GitHub Actions 编译。真实 WebDAV 账号的连接、MKCOL、上传、列表、选择恢复及真机本地文件路径由用户验收。

### 视觉、便签详情、拖拽、统计联动与原生闹钟重构

- 手动新增/编辑备忘录改为多张毛玻璃分区卡：标题与三行内容一张卡，分类和优先级为带图标、分隔线、自定义箭头的玻璃选择行，计划时间与原生提醒独立一张卡；取消原生白色输入底色，统一圆角、内阴影、焦点边框、深色主题与底部玻璃胶囊按钮。
- 便签列表（含已完成浮层）点击后改为进入独立 `/notes/:id` 详情页，参考备忘录详情的返回头、毛玻璃详情卡、四按钮操作区与窄屏网格；支持查看完整正文、元信息、置顶/完成状态、编辑保存、完成/重启、删除与返回列表。移除列表内嵌的大块编辑面板。
- 全局底部导航监听文字输入 focus 与 `visualViewport`：移动端任何搜索框、输入框、文本域聚焦时导航滑出隐藏，视口恢复或焦点结束后恢复，避免输入法遮挡。
- 统一全局按压反馈：所有可用按钮、设置项、分类/统计 pill、历史项、可点击卡片与链接按钮按下缩放 `.965` 并轻微降低亮度，延续现有毛玻璃选中态；拖动中/已进入拖动准备的卡片排除，避免覆盖实时位置 transform。
- `useLongPressReorder` 重做：卡片主体按住 0.6 秒进入 `drag-ready`，移动后跟随手指；四点手柄按下立即拖动；0.6 秒前移动超过阈值仍让原生滚动接管。拖动期间按原始高度/间距计算其他卡片的实时让位位移并平滑动画，松手后乐观重排、持久化并回读。Memo 与便签均使用四点手柄；批量选择态禁用。
- 便签同一手势区分“0.6 秒拖动”和“2 秒复制”：按住 0.6 秒后移动即拖动并取消复制；保持静止到 2 秒直接复制正文（空正文回退主题），用轻量 toast 反馈且不触发详情跳转；剪贴板优先 `navigator.clipboard.writeText`，旧 WebView 回退 `execCommand('copy')`。
- 备忘录主页统计改为与分类同风格的紧凑横向毛玻璃条：六张等比卡为“全部、今日待办、即将提醒、已过期、已完成、已删除”，宽约100px、高36px，不足时横向滑动；“全部”选中为黑色底白字。`MemoService.getStats(referenceTime, categoryId?)` 为全部查询追加相同分类 scope，`MemoStore.setFilter` 同时刷新列表/统计；未分类使用 `category_id IS NULL`。分类内“一键清空”也按当前分类读取并清空，不再跨分类误删。

### 原生闹钟调度与发声修复

- 调度由普通 `setExactAndAllowWhileIdle` 升级为系统 `AlarmManager.setAlarmClock(AlarmClockInfo)`，首轮、连续三次后续、重启/时区重排统一使用；系统按闹钟优先级和状态栏闹钟标记管理。精确闹钟缺失仍拒绝注册，但 Android 13+ 通知权限不再阻止调度落库，只影响通知/全屏视觉。
- 旧实现只靠通知渠道发声，全屏 Activity 本身静音；通知渠道被静音或权限缺失时完全无声。新增 `ReminderNotifications` 共享高优先级 `CATEGORY_ALARM`/FullScreenIntent 通知与 v4 静音视觉渠道；`ReminderReceiver` 到点后启动原生 `ReminderRingService`，用 `USAGE_ALARM` 的 `MediaPlayer` 循环播放系统默认闹钟铃声并驱动 `Vibrator`，约15秒自动停止发声，连续三次按设置间隔再次触发。
- `ReminderRingService` 声明 `mediaPlayback` 前台服务类型并加入 `FOREGROUND_SERVICE`/`FOREGROUND_SERVICE_MEDIA_PLAYBACK`；`ReminderAlarmActivity` 指定闹钟音量流，关闭时停止铃声服务并取消通知；取消提醒同样停止当前铃声。即使通知权限未开启，前台服务仍会尝试播放铃声和震动。

### 本轮验证

- `npm run typecheck` 通过；Vitest 5 共 19 个测试文件、107 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- `tests/memoCompletion.spec.ts` 新增分类统计/分类清空用例，验证全部、工作、生活分类的六项计数、切换分类同时刷新统计、清空工作过期项不影响生活项；`tests/reorderPreview.spec.ts` 3 个用例验证上下拖动时不同高度卡片的让位距离。原有助手/历史/提醒单测全部回归。
- 当前会话未安装本地 JDK/Android SDK，没有执行 Java 编译或真机响铃；新增 Java 服务/广播/Manifest 由 GitHub Actions 签名 Release 构建与用户真机验收。需真机确认系统闹钟调度、锁屏/后台铃声、连续三次、取消、重启、通知权限拒绝场景，以及毛玻璃表单、便签详情、0.6/2秒手势、动态换位、复制反馈、键盘隐藏和统计横滑外观。

### 提前提醒兜底与彻底移除备注通道

- 真机样本根因：模型收到“明天10点半送孩子补英语，提前20分钟提醒我”后，没有填 `remind_before_minutes`，反而把“提前20分钟提醒”放进旧 `remarks`；APP 当时仍接受并保存模型 `remarks`，详情页也继续显示该列，所以最终虽有10:30备忘录，但真实提醒仍按10:30开启，错误短语却出现在“备注”。
- 固定协议 JSON 模板、`AssistantPlan`、`AssistantClearableField`、自然语言修改和新建参数均移除 `remarks`；规则明确补充地点等全部信息只进 `content`。`parseAssistantPlan` 忽略模型额外输出的旧 `remarks` 与 `clear_fields:remarks`，`ChatService` 和 `AssistantOperationService` 不再把它写入新备忘录，避免换一个模型或旧习惯继续复现。
- `MemoVoiceDraft`、手动新增/编辑表单和详情页移除全部备注读写与渲染；新自然语言整理摘要不再携带备注。底层 `memo.remarks` 列及内部撤回快照保持结构兼容，旧用户历史值不被物理销毁，但不再显示、编辑或由 AI 写入。
- 新增 `src/utils/reminderOffset.ts`：模型解析后，`applyExplicitAdvanceReminder` 仅对带有提醒语义的明确“提前/提早/早点/早 N 分钟”从句核对原话，支持阿拉伯数字、中文数字、半小时/一刻钟/一个半小时/小时/分钟/天等常见中文时长；模型漏填或填错 `remind_before_minutes` 时纠正为正确分钟数，清掉误填的延后/相对字段，并从误写入的 `title`/`content` 剥掉同一提醒从句。“提前20分钟出发”没有提醒语义，不会被误判。该兜底只覆盖显式提前提醒；延后与相对当前时间仍由模型语义参数处理。
- 主聊天创建/修改与手动新增的“识别自然语言”共用该兜底。修复多轮上下文中兜底零值覆盖旧延后/相对值、以及 `before` 非空时误把已修正的提前量清零的问题；手动自然语言草稿现在携带并回填 `remindBeforeMinutes`/`remindAfterMinutes`，保存后原生闹钟按 `reminderTriggerAt` 注册。截图句的回复从笼统“提醒已开启”变为包含“提前 20 分钟”和实际 `10:10` 提醒时间。

### 提前提醒与备注收口验证

- `npm run typecheck` 通过；Vitest 5 共 18 个测试文件、103 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增 `tests/reminderOffset.spec.ts` 3 个用例覆盖常见中文时长、非提醒“提前出发”不误判、模型字段为空/错误时覆盖并清理 title/content 泄漏；`tests/assistantUpdate.spec.ts` 增至12个用例，直接模拟截图模型返回 `remarks:"提前20分钟提醒我"` 且 `remind_before_minutes:null`，验证创建和更新均落库 `before=20`、正文/备注为空、原生提醒注册在10:10；同时验证旧 `remarks` 被解析器忽略、AI 清空指令不再改备注。
- `tests/voice.spec.ts` 新增用例验证手动自然语言整理在模型漏填时仍回填 `remindBeforeMinutes=20`，并断言发给模型的 system prompt 不含 `remarks`；既有人工编辑/构建由类型检查与生产构建覆盖。真实 `deepseek-flash` 后续表现及详情页/闹钟真机展示由用户复验；当前环境仍未执行本地 Gradle/Android 构建。

### AI 历史、闹钟已提醒与便签已完成记录清理

- AI 助手历史抽屉的每条会话后新增独立的删除图标按钮；标题、时间与点击切换会话区域保持细长布局，删除按钮不触发会话切换。点击后二次确认，删除该会话、级联消息以及关联的 `assistant_operations` 记录；不再把聊天原话残留在数据库或备份中，已创建的备忘录和便签保持原状。正在生成回复时删除与清空按钮禁用。
- AI 助手历史抽屉右下角新增“清空记录”，二次确认后调用 `DefaultConversationService.clear()`：在同一事务内删除全部 `ai_conversations`（消息级联）及 `conversation_id IS NOT NULL` 操作账本；未关联会话的独立操作保留。若当前正在查看的会话被单条删除或全部清空，界面同步回到空白新对话；历史抽屉保持打开并显示空状态。
- 闹钟“已提醒”每条真实触发记录后新增同款删除图标，右下角新增“清空记录”。`DefaultReminderService.removeTriggeredHistory(id)` 与 `clearTriggeredHistory()` 只删除 `reminder_fires` 历史行；不删除备忘录、不取消或重排 `reminder`，一次性已触发状态与重复提醒下一次计划均保持。
- 便签“已完成”每条卡片已有删除图标，本次不再叠加单条删除，只在抽屉右下角新增“清空记录”。`DefaultQuickNoteService.removeArchived()` 只对已完成且未删除的便签写 `deleted_at`，与现有单条删除同为软删除；普通便签不受影响。清空失败在抽屉内显示原因。
- 新增共享组件 `HistoryDeleteButton.vue`（危险色垃圾桶图标）与 `HistoryClearButton.vue`（右下角文字胶囊），三处抽屉统一视觉与禁用/清空中文案。

### 历史记录清理验证

- `npm run typecheck` 通过；Vitest 5 共 17 个测试文件、97 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增 `tests/historyCleanup.spec.ts` 3 个集成用例：单条/全部删会话同步清除消息和关联操作账本、保留独立操作及已创建备忘录；单条/全部清闹钟历史只写 `reminder_fires`，已排提醒和业务备忘录仍为 scheduled/active；清空已完成仅软删除归档便签，普通便签保留，重复清空返回 0。
- 按钮位置、触控命中、确认弹窗与清空后空状态由用户真机复核；当前环境未执行本地 Gradle/Android 构建，签名 APK 由推送后的 GitHub Actions 产出。

### 备忘录批量清理与回收站批量永久删除

- “已过期”和“已完成”列表标题右侧新增“一键清空”。点击后显示带条数的危险操作确认；确认调用 `MemoStore.clearMemosInView(view)`，按整个视图取得全部记录并逐条软删除到“已删除”，不因当前搜索词或分类筛选只清掉一部分。清空不会直接销毁数据，进入回收站后仍可单条恢复；已完成记录保留完成状态，恢复后回到“已完成”。
- 清空时调用 `softDeleteMemos(ids)`：逐条写 `deleted_at`，尽力取消对应原生提醒，最后统一刷新列表、统计、分类及时间监听数据。中途异常也在 `finally` 刷新，避免界面停留在部分完成的旧快照。
- “已删除”列表新增“批量处理”。进入后标题区提供“全选/取消全选”、带已选数量的“删除（N）”及“完成”退出按钮；卡片左侧显示勾选框，点击卡片只切换选择，不进入详情。批量态隐藏恢复、置顶、分类下拉、完成/重启、喇叭、删除与拖动手柄，并禁用长按排序，避免选择时误触业务操作。
- 批量永久删除经二次确认后调用 `purgeDeletedMemos(ids)`，仅删除 `deleted_at IS NOT NULL` 的回收站记录；混入正常备忘录或不存在 ID 时不会误删，返回值只统计实际删除数。删除前尽力撤销可能残留的原生提醒，SQLite 级联清理提醒与分类建议；`reminder_fires` 真实触发历史和操作日志保留。
- `src/services/contracts.ts` 的 `MemoService` 契约与默认实现新增 `purge(id)`；`MemoHomeView` 标题行改为可换行的小型胶囊操作区，危险操作使用主题红色，执行期间按钮禁用并显示“处理中…”。

### 批量清理验证

- `npm run typecheck` 通过；Vitest 5 共 16 个测试文件、94 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- `tests/memoCompletion.spec.ts` 新增两个集成用例：搜索只命中一条过期记录时，一键清空仍移走全部过期项且取消其提醒，随后清空全部已完成项，确认统计与回收站内容正确且已完成项可恢复；回收站批量永久删除只移除已软删除记录并级联清理提醒，混入的正常记录及其已开启闹钟保持 `scheduled`，不存在 ID 被跳过。
- 批量选择样式、窄屏按钮换行与真机触控命中由前端构建及用户真机确认；当前环境未执行本地 Gradle/Android 构建，签名 APK 由推送后的 GitHub Actions 产出。

### 提前提醒、延后提醒与相对当前时间提醒

- 根因：此前协议只有事项的 `date/time`，没有“提前多久提醒”的结构字段，因此“明天10点半送孩子，提前20分钟提醒我”会把提前说明写进正文，实际仍按10:30注册提醒。
- 固定协议新增三个互斥整数分钟字段（0～10080 或 null）：`remind_before_minutes` 事件前提前量、`remind_after_minutes` 事件后延后量、`remind_in_minutes` 从当前本地时间起算的相对提醒。新增示例：“10点半事项提前20分钟”→实际10:10；“10点开会结束后50分钟”→实际10:50；“一会去打球50分钟之后提醒”→以当前时间+50分钟同时作为计划与提醒。明确提前/延后只移动提醒触发时间，不移动事项时间；`remind_in` 才能在不知道事项钟点时把相对时刻变成计划时间。
- 三个字段是由模型理解任意自然说法后返回的结构化参数，不是固定口令或 APP 关键词匹配。提示明确要求先判断时长相对哪个基准：事项开始前、明确事项结束后或从当前时间倒计时；覆盖“开会前半小时叫我”“结束后再过多半小时提醒”“从现在起50分钟后提醒”等不同说法，语义无法确定时不由 APP 硬猜。
- 数据库迁移 v12：`memo` 新增 `remind_before_minutes` 与 `remind_after_minutes`（默认0、CHECK 0～10080，不能同时大于0）。`Memo`、创建/更新输入、列表映射和操作日志快照同步；旧数据自动为0。备份动态列自动包含。
- 新增 `reminderTriggerAt(scheduledAt, before, after)`；AI 创建/修改、卡片喇叭开关、手动编辑保存、软删除恢复、完成重启、失败补偿 `reconcile` 都按同一公式计算实际触发时间。提前或延后导致触发时间已过时明确提示/由卡片拒绝开启。
- `AssistantOperationService.createMemo/updateMemo` 接收并回读提前/延后字段；修改提醒偏移自动开启并按新触发时间重排，完成/关闭/清空计划时间会取消。修改快照包含两字段，撤回时同时恢复原策略与原提醒时间。AI 回复明确显示策略及实际提醒时间，例如“提前20分钟，2026/12/27 10:10提醒”。
- `MemoCard` 在已开启提醒且设有提前/延后策略时显示“提前 X 分钟提醒”或“延后 X 分钟提醒”；`MemoEditorView` 保存已有策略时按实际触发时间注册，不会因手动编辑而丢失。

### 提醒偏移验证

- `npm run typecheck` 通过；Vitest 5 共 16 个测试文件、92 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增测试覆盖：v12 两列默认0；协议解析 before/after/in；截图场景10:30事项保存正文为空、提前20分钟、原生提醒10:10，并将 failed 提醒按原策略 reconcile；`remind_in_minutes=50` 保存到 now+50 且提醒同刻；明确事件后延后50分钟保持事件10:00而提醒10:50；AI 将提前20改延后50后恢复旧策略与10:10提醒。原有 reconcile past/cancelled 规则回归通过。
- 真实模型仅输出中文数字/相对时长时仍依赖提示词与模型遵循；APP 已对结构化分钟数和触发时间做确定性校验、持久化与原生注册。真机到点触发沿用原 AlarmManager/通知测试边界，由 Runner/用户验收。

### README 改为面向使用者的项目首页

- 重写根目录 `README.md`：从内部开发过程、实现细节和阶段流水账，调整为常规项目首页结构——项目图标与简介、功能亮点、下载安装、首次配置、使用方法、AI 对话示例、修改撤回、原生提醒、数据隐私、个性化设置、开发命令和文档入口。
- 删除大段内部实现说明；完整架构、迁移、验证证据与开发流水账继续保留在 `docs/` 和 `prompts/README.md`，根 README 只保留外部使用者需要的信息。
- 使用默认“思维清单”图标作为项目标识，并检查 README 中所有本地文档链接均存在。本次仅调整文档，不修改运行代码。

### AI 自然语言修改备忘录与模型意图值自动还原

#### 修改协议与模糊匹配

- `AssistantPlanAction` 新增 `update`，JSON 输出新增 `status`（completed/active）、`reminder_action`（enable/disable）、`clear_fields`（schedule/content/remarks/category）与 `revert_previous:boolean`。固定协议规则11定义 target 必须描述旧事项、顶层字段表示新值；支持标题、内容、备注、分类/未分类、计划时间、优先级、完成/重启、单个提醒开关。
- `ChatService.handleUpdate` 复用语义候选解析 `resolveCandidates(kind=memo, includeCompleted)`：按主要事项关键词/同义词做包含匹配，精确标题优先；唯一候选直接修改，多条列出细长候选并持久化 awaiting_input，用户回复序号后把首轮 `updateArgs` 与新候选合并执行；无命中不写入。已完成事项也进入更新候选，可重新打开。
- 只改日期保留原时刻、只改时刻保留原日期；完整日期时间交 TimeParser，过去或缺失继续追问；分类从启用分类匹配，支持 clear_fields 或“未分类”；空字段与非法修改不写库。
- `AssistantOperationService.updateMemo` 修改后逐字段回读校验；失败时按原 patch 尝试恢复。提醒副作用：改计划时间时保留既有开启状态并重排到新时间；完成/关闭提醒/清除计划时间取消；明确开启重新 schedule；改标题/内容时刷新已开启提醒的原生通知；提醒失败保留备忘录修改并返回 warning。

#### 前置快照、可点击纠错与模型布尔意图

- 每次成功 update 的 `assistant_operations.payload` 保存 `before`（id/title/content/remarks/categoryId/scheduledAt/timezone/priority/status/completedAt）、`reminderBefore`（status/remindAt/repeatRule）、`updatePatch` 与实际改动字段。成功回复在真实修改摘要后提示“如果不是你想要的结果，可以撤回本次修改。”，并附带可点击按钮“撤回本次修改”（`AssistantView.correction-reply`）。按钮只发送普通用户消息，不再是本地固定口令。
- 固定协议要求模型**每次**返回 `revert_previous:true|false`：模型分析整句语境是否希望撤回刚才的 AI 修改；“撤回本次修改/撤销刚才的修改/恢复修改前/这次修改不符合预期/不是这个/刚才那个不对/弄错了/改回来”等任意等价表达都可为 true；正常新修正“不是明天，是后天”明确为 false。APP 的 `handlePlan` 只读取该布尔值（兼容旧 `revert_update` action）调用还原，不使用关键词正则硬匹配用户原句。
- `revertLatestUpdate` 只恢复本次 AI update 实际改过的字段，不覆盖用户之后手动改的无关字段；完成态用 complete/reopen 还原，提醒按 before/reminderBefore 恢复到原计划/取消状态并刷新原生注册，回读验证。operation result 标记 `reverted:true, reversible:false`；同一操作重复被判定撤回时提示已经还原，不会继续撤销更早修改。
- 模型 action=delete 但用户是在“取消提醒/关掉闹钟”时 APP 确定性改路由为 `update reminder_action=disable`，只取消提醒，绝不删除事项。

### 修改与还原验证

- `npm run typecheck` 通过；Vitest 5 共 16 个测试文件、87 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增 `tests/assistantUpdate.spec.ts` 6 个用例：解析 update/revert_previous/status/reminder_action/clear_fields；模糊 target 一次修改标题/分类/优先级/时刻并保留原日期、提醒重排；模拟模型对“刚才改的那个不对，我要原来那个”返回 `revert_previous=true` 后无硬匹配地恢复全部字段与原提醒，重复 true 不误撤更早操作；多候选先询问再按序号合并修改；完成取消提醒并可还原 active+原提醒；清空正文/备注/分类后完整恢复；提醒 enable/disable 不删除事项。
- 既有“取消提醒不落入删除”测试更新为实际取消提醒且备忘录未删除。可点击纠错按钮/气泡渲染由模板类型与生产构建验证；真实 `deepseek-flash` 对 update 字段与 `revert_previous` 的语义判断稳定性由用户账号联调，若偶发误判下一步可增加还原确认层。

### APP 内置日常时间理解与中文口语提示协议

- 按用户要求把已发现的问题直接修在 APP 内置固定协议 `src/ai/assistantProtocol.ts`，不依赖远程个性提示词；同时更新内置 `DEFAULT_ASSISTANT_PROMPT` 与 `prompts/memo-agent.json` 版本 `2026.12.26.2`，后者仅为发版后的轻量补丁示例。
- 时间字段输出硬契约：`date_expr` 只允许 `today/tomorrow/yesterday/YYYY-MM-DD/null`，`time_expr` 只允许24小时制 `HH:mm/null`，禁止“今晚/明早/晚上八点/下午5点”等中文直接写入；中文数字必须转阿拉伯数字；`repeat_rule` 白名单不变且禁止 Unix 时间戳/毫秒数。
- 日常推断规则：只给时刻默认今天；未说上午/下午时按运行时当前本地时间取今天最近且合理的未来生活时段（08:30“10点去开会”→today 10:00；15:00“5点接孩子”→today 17:00；11:00“1点”→13:00）；今晚八点→today 20:00，明早7点→tomorrow 07:00；今天时刻已过去仍输出 today+HH:mm，由 APP past_time 追问，禁止擅改 tomorrow 或清空字段。
- 中文口语归一化总结直接写入固定 system prompt：
  - 儿化/口语日期：今儿、今儿个、今早、今晚→today；明儿、明儿个、明早、明晚→tomorrow；昨儿、昨晚→yesterday；后天/大后天/周几/下月几号只有可唯一计算时才转 `YYYY-MM-DD`；改天/过几天/月底/下月/周末/有空等模糊安排不猜日期。
  - 钟点与时长：中文数字零〇一二两三四五六七八九十十一十二；“X点半/X点一刻/X点三刻/差一刻X点/差十分X点”；中午12点=12:00，今晚/半夜12点跨次日00:00，今晚凌晨1点=次日01:00；十分钟后/半小时后/两个小时后/一个半小时后按当前时间换算并处理跨午夜；一会儿/待会/晚点/回头/马上/过阵子不编造具体时刻；只说早上/下午/晚上而无小时时 `time_expr=null`，明早/明晚仍填 tomorrow 日期。
  - 标题与内容：去掉“嗯/啊/那个/就是/帮我/麻烦/记一下/备忘一下/提醒我一下/别忘了/记得/我得/我要/要”等语气、礼貌和提醒前缀，压缩为简短动宾标题（帮我记一下明天下午三点开会→开会；别忘了后天交报告→交报告；我得去接孩子→接孩子）；地点、人名、金额、携带物放 content；纯记忆无时间无提醒语义仍进便签。
  - 意图与上下文：不是明天是后天/改成五点/应该是下午/刚才说错了覆盖待补充字段；去不了了/参加不了/不开了/饭局吹了黄了/算了不去了按语义删除，而别提醒我/把提醒关了/不用叫我只是关闭提醒；到时候/老时间/照昨天/跟上次一样在无可解析上下文时不猜具体时间。
- 固定协议加入五组标准时间 JSON 示例与六组中文口语关键字段映射（十点半开会→10:30、三点一刻取快递→15:15、五点三刻接孩子→17:45、两个小时后吃药→22:15、23:45半小时后关火→tomorrow00:15、晚点提醒我交水费→date/time null + schedule_requested true）。

### 时间提示协议验证

- `npm run typecheck` 通过；Vitest 5 共 15 个测试文件、81 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- `tests/phase3.spec.ts` 新增两组断言，验证最终 system prompt 含标准日期/时刻白名单、禁止中文时间、只给时刻默认 today、10点/5点推断、今晚/明早 JSON、过去不改明天，以及儿化日期、中文钟点/半刻差、相对时长跨午夜、模糊时间不猜、标题去语气词、改口、口语取消/关提醒区分。
- 本轮只加强模型提示与输出格式约束，不新增确定性中文解析器；真实 `deepseek-flash` 是否稳定遵循需用户账号验证。若仍返回非标准格式，应在 APP 内增加中文时间归一化兜底，而不是继续依赖远程提示词。

### 默认思维清单图标、分类 Emoji 收藏与倒计时呼吸分级

#### APP 默认图标

- 默认图标统一改为 `brain`“思维清单”：新增 `DEFAULT_APP_ICON_STYLE='brain'`，`appIconUrl` 回退、`iconBridge.getStyle()` 无存储/非法值兜底均使用它，图标选择页初始勾选与设置页预览随之显示思维清单。
- `AndroidManifest.xml` 交换启动别名默认状态：`MainActivityAlt`（`ic_launcher_brain`）`enabled=true`，蓝色 `MainActivityDefault` 关闭；Application 的 icon/roundIcon 也指向 `ic_launcher_brain`。`DynamicIconPlugin` 的 setIcon 默认与旧别名迁移 fallback 从 default 改为 brain。
- `iconBridge.syncNative()` 在应用启动时把当前选择同步到原生：旧版本从未主动选过图标（localStorage 无记录）的用户迁移到思维清单；曾经明确保存过 `default` 蓝色或 `glow` 的用户仍保留自己的选择。设置页切换后仍写回 localStorage 与原生别名。

#### 分类管理自定义 Emoji 收藏

- 图标选择弹窗标题栏关闭 `×` 左侧新增 `＋` 按钮；点击展开输入条，可输入或粘贴一个 emoji 并点“添加/键盘完成”。支持变体选择符、keycap、国旗、肤色与 ZWJ 家庭组合；使用 `Intl.Segmenter` 限定一个 grapheme，拒绝普通文字、多个 emoji、与 72 个预设或已收藏项重复，以及超过 36 个的收藏。
- 自定义收藏持久化到 SQLite `app_settings` 的 `category.custom_icons.v1`（随备份迁移），组件挂载读取、添加/删除后立即保存。每次新收藏 prepend 到 `customIcons` 最前，因此新增图标默认出现在图标网格第一位；随后才是 72 个预设和旧备忘录引用的非预设当前图标。
- 每个自定义收藏图标右上角显示红色圆形 `×` 删除角标，点击只移除该收藏并保持其他收藏的新旧顺序；若当前正在编辑的分类选中了被删收藏，则表单图标回退到系统默认 📁。已保存分类的 icon 字符串不被改写，旧自定义图标仍兼容显示。收藏输入行可保持打开连续添加，关闭/返回会清空未提交输入与错误。

#### 备忘录倒计时视觉分级

- `memoTimeState` 兼容保留 normal/upcoming/due/overdue 供列表与统计使用；新增 `memoTimeUrgency` 把活动定时事项细分为 normal、two-hour、one-hour、imminent、due、overdue，仍由每秒响应的 `now` 计算，不依赖重新进入页面。
- 距计划时间大于 2 小时为普通卡片；不超过 2 小时且大于 1 小时使用 2 秒周期呼吸（slow pulse）；不超过 1 小时且大于 30 分钟切换为 1 秒周期呼吸（fast pulse）；进入最后 30 分钟切换为深红常亮（imminent）；到达计划时间当分钟继续深红常驻并显示“到点提醒”，满 1 分钟归入已过期。呼吸同时作用于卡片光晕与内部深红渐变叠层，状态徽章/即将提醒统计红色保持。

### 图标、收藏与倒计时验证

- `npm run typecheck` 通过；Vitest 5 共 15 个测试文件、79 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增测试验证 emoji 单 grapheme（含 ❤️/ZWJ/1️⃣）、拒绝文字与多 emoji、新增置顶/去重/数量上限、持久化解析与删除保序，以及默认图标常量/选项/回退均指向 brain；倒计时测试覆盖 >2h、=2h、1h 边界、30m 边界、到点与满 60s 及原状态兼容。
- 本地无 JDK/Android SDK，未运行 Gradle/Java 编译；Manifest 默认别名、升级迁移是否保留已选图标需 GitHub Runner/真机安装验证；收藏输入法 emoji、删除角标与 2s/1s 呼吸观感由用户真机确认。

### 自然语言输入点外丢弃与 AI 助手单行输入

#### 备忘录自然语言输入条

- `NaturalLanguageMemoPrompt` 打开时新增全屏透明关闭层（z41，输入 dock 为 z42）：点击输入框外任意位置（页面、标题区、底部按钮、底部导航或再次点击识别入口）由关闭层接收第一次点击，不穿透触发下层操作。
- 抽出 `dismiss()` 同时设置 `open=false, text=''`；点外部、点“取消”或再次点击识别按钮关闭时都丢弃尚未提交的文字，不写入组件状态之外。再次点击“识别自然语言”重新弹出空输入条并聚焦；只有点击星芒识别按钮提交时才保留文字并回填表单。

#### AI 助手单行对话框

- 移除键盘/语音模式切换、整块 `voice-pad` 与可变高 `textarea`，输入区固定在同一个圆角容器的一行内：前置圆形语音图标 → 单行 `<input type=text>` → “发送/停止”按钮。用户可直接用输入法输入文字并回车/点发送，不再切换到键盘模式。
- 前置语音图标始终显示：语音模型可用时点击开始录音，录音中图标切为停止方块并脉冲，输入框临时禁用并显示“正在准备录音/正在录音，点按麦克风结束/正在识别语音”；识别成功仍直接作为用户文字消息先持久化再交给智能体。
- 语音模型未配置、无 Key 或停用时，不在页面初始/键盘输入阶段显示任何语音警示；点击语音图标才调用 `showSpeechNotice`，在输入条上方浮出临时红色提示“尚未配置/全局禁用/仅可使用键盘输入”。提示约 4.5 秒后自动消失，用户开始输入时提前收起，不占据输入行高度，也绝不调用 `AudioRecorderPlugin`。

#### 聊天框残留方形阴影根因修复

- 排查确认上一版只移除了旧 `textarea` 自身的聚焦 `box-shadow`，但外层 `.wechat-composer` 仍使用 `var(--glass-shadow-float)`，`.send-button` 仍有 `0 7px 16px` 阴影，所以真机仍能看到输入框/发送按钮后方的方形投影。
- 本次同时清除 `.wechat-composer`、`.composer-voice`、`.composer-input`、`.send-button` 的 `box-shadow`（外层使用 `none !important` 并 `filter:none`），取消发送按钮阴影过渡；单行输入移除原生 `appearance`、背景图和焦点 outline，聚焦只让外层圆角边框换色。

### 输入条与单行助手验证

- `npm run typecheck` 通过；Vitest 5 共 15 个测试文件、74 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 点外关闭与清空、重新打开为空属于组件触控/输入法事件；语音图标条件提示、4.5 秒清理、录音中单行状态、外层与发送按钮零阴影及 Android WebView 真机观感需由用户最终确认。当前环境未安装本地 JDK/Android SDK，未执行 Java/Gradle。

### 备忘录详情分类下拉、返回列表与默认全部筛选

- 备忘录详情页“分类”由静态徽章改为可操作下拉：触发器显示当前分类图标/名称或“未分类”、保存中状态与旋转箭头；菜单列出“未分类”和全部启用分类，并保留旧备忘录引用的已停用当前分类，当前项高亮且带勾选。点击选项调用 `memoStore.updateMemo(id, { categoryId })` 立即保存，成功更新详情快照，失败在页面错误条提示；固定遮罩点击外部关闭，菜单独立滚动并提升层级。
- 详情操作区新增显式“返回列表”按钮（位于编辑与删除之间），与标题栏返回箭头同时保留；操作区改为四列紧凑网格适配窄屏。
- `MemoStore` 新增 `resetSmartFilter(reload)`：把统计筛选恢复为默认 `pending`（标题显示“全部”），已初始化且原筛选发生变化时重新加载列表。`MemoHomeView` 挂载时先无刷新重置再初始化；`BottomNav` 每次点击“备忘录”入口——包括当前已在该页时再次点击——调用重置，因此点过“今日待办”等统计后再次点备忘录会恢复全部；前往闹钟/便签再通过底部导航或返回进入同样恢复，不保留旧统计高亮。
- 默认标题由“全部待办”简化为“全部”，其余统计筛选的点击切换逻辑保留。

### 详情与筛选验证

- `npm run typecheck` 通过；Vitest 5 共 15 个测试文件、74 个用例全部通过；新增测试验证从“已完成”统计调用 `resetSmartFilter` 后恢复 `pending/全部` 并刷新为默认待办，以及详情分类写入可从未分类/指定分类之间双向更新并同步列表；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 分类菜单定位、点外关闭、窄屏四按钮排版、重复点击底部“备忘录”恢复全部的真机触控效果由用户复验；未执行本地 Java/Gradle。

### 备忘录新增精简、自然语言填表与语音入口全局门控

#### 手动新增与编辑表单

- 按用户澄清保留备忘录编辑页原有标题、返回入口、表单风格与字段顺序，只调整新增/保存方式和高度：删除 `SwipeToSave`，新增与编辑底部统一为可直接点击的“取消 / 保存”；移除新增页 `VoiceMemoBubble` 与全部录音逻辑。
- 内容框由 5 行改为固定 3 行高（`rows=3`、禁止拖拽拉高），移除可见“备注”栏。数据库 `memo.remarks` 保持兼容：编辑旧备忘录时原值仍随 payload 写回，不会因界面隐藏而清空；新建时为空。
- 收紧表单间距与控件内边距、缩短标题区域，让标题、三行内容、分类/优先级、时间、提醒和底部按钮尽量一屏显示；计划时间自动提醒、权限失败保留备忘录及编辑行为保持不变。

#### 纯文字自然语言快捷填表

- 新增 `NaturalLanguageMemoPrompt.vue`：手动新增页标题右侧展示方形双气泡（微信式聊天）图标，下方标注“识别自然语言”。该入口只在新增页出现，仅接收输入法文字，不调用 `AudioRecorderPlugin` 或 `SpeechInputService`，不申请麦克风。
- 点击后在底部导航上方弹出单行横向输入条与尾部 AI 星芒识别按钮；支持回车/点按识别、取消关闭、识别中禁用重复提交。提交后关闭输入条并调用现有 `MemoVoiceExtractionService`，复用唯一备忘录智能体的 JSON 协议与 `TimeParser` 回填标题、内容、分类、优先级、计划时间、重复规则和提醒。
- 回填完成后通过 `nextTick` + `requestAnimationFrame` + `scrollIntoView({behavior:'smooth',block:'center'})` 自动把“取消 / 保存”操作区滚到可视位置，用户可直接点击保存。对话模型缺失/失败时仍保留输入文字填入标题正文并提示手改；保存后才把输入与整理摘要写入会话历史，未保存不产生无效历史。
- 原有“语音备忘录”会话标题/摘要文案改为“智能整理”和“自然语言”，`MemoVoiceExtractionService` 的降级提示改为“输入内容/可整理内容”，避免新增页继续出现已移除的语音术语。

#### 语音模型缺失时全局禁用语音识别

- `SpeechInputService.availability` 在缺少语音模型或 API Key 时的原因明确写为“语音识别已在全局禁用，当前仅可使用键盘输入”，同时保留前往“设置 → 模型配置 → 语音识别模型”的指引。
- `AssistantView` 新增 `usesVoiceInput = speechAvailable && inputMode === 'voice'`：语音模型不可用时即使状态仍为 voice 也强制渲染普通 `textarea`，不显示键盘/语音切换按钮与录音面板，`toggleInputMode`、`beginVoice` 和 `toggleVoice` 均拒绝进入语音模式；红字门控原因始终显示在输入区，发送按钮只对键盘文字生效。模型配置完整并回到助手页后恢复键盘/语音切换。
- 聊天输入框清除 WebView/浏览器原生样式：`appearance:none`、透明 tap highlight、无背景图、`box-shadow:none`，`:focus`/`:focus-visible` 只改变圆角边框颜色并移除 outline，解决输入框聚焦或点击后残留系统方框影子的问题。

### 备忘录与语音门控验证

- `npm run typecheck` 通过；Vitest 5 共 15 个测试文件、73 个用例全部通过（更新语音可用性断言，缺少模型/Key 必须包含“全局禁用”和“仅可使用键盘输入”）；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 仍受环境限制：未在本地执行 Java/Gradle 编译；AI 助手语音条件渲染、红字门控、输入框去原生方框影，新增页一屏高度、三行内容、底部按钮、输入条位置/软键盘避让及自动滚动落点需由推送后的 GitHub Actions 与用户真机最终确认。

### 云端语音输入、模型用途分类与用户消息先留存

#### 模型配置

- `ai_models` 新增迁移 v11 的 `purpose TEXT NOT NULL DEFAULT 'chat' CHECK (purpose IN ('chat','speech'))` 与 `(purpose,is_enabled,is_default)` 索引；旧模型升级后全部保持为对话模型，备份继续按实际列自动导出/恢复。
- “模型配置”拆为“对话模型（必配）/ 语音识别模型（语音输入必配）”两个页签，分别维护默认、启停、密钥和缺失提示；首条模型的自动默认逻辑不再被表单的 `is_default=false` 覆盖。AI 助手下拉、`ChatService.resolveModel`、`MemoVoiceExtractionService` 与智能体设置只读取启用的 `chat` 模型；`speech` 只供语音输入服务使用。
- 语音识别预置 OpenAI（`whisper-1` / `gpt-4o-mini-transcribe`）、硅基流动（`FunAudioLLM/SenseVoiceSmall` / `TeleAI/TeleSpeechASR`）、智谱 `GLM-ASR-2512`、Z.ai `GLM-ASR-2512`、Groq（`whisper-large-v3-turbo` / `whisper-large-v3`）和自定义 `/audio/transcriptions` 兼容接口。凭据只保存到安全存储；智谱/Z.ai 官方单段限制 30 秒，实际录音上限自动取用户设置与厂商上限的较小值。
- 语音识别页签内可配置单次最长 30/60/120 秒、中文/英文/自动识别（`app_settings` 的 `speech.input.settings.v1`）。对硅基流动/智谱等未声明可选字段的预置接口只发送官方支持的 `file/model`，不强行附加语言或 `response_format`。

#### 原生临时录音与云端转写

- 新增 `AudioRecorderPlugin` 与 `audioRecorderBridge`：运行时请求 `RECORD_AUDIO`，使用 `AudioRecord` 以 16kHz、单声道、PCM16 采集；PCM 仅保存在原生内存，`stop()` 封装 44 字节 WAV 头并一次性返回 base64，不创建音频文件。原生线程按最长时长自动停止，JS 另有安全停止定时器；权限拒绝、设备初始化/读取失败、手动停止、重复开始、插件销毁均有明确返回与释放。
- 新增 `SpeechInputService`：查询默认启用的语音模型及安全存储 Key，校验录音与厂商时长，构造 `FormData(file, model[, language][, response_format])` POST 到 `${baseUrl}/audio/transcriptions`，使用 Bearer 鉴权、15–180 秒超时、可操作的权限/接口/限流/空转写错误；错误不输出 Key，结束或失败后清零并断开临时字节引用，音频不写 SQLite、设置、备份或日志。
- AI 助手录音流程改为点按开始/点按结束→“正在识别…”→识别文字直接作为普通用户消息发送，不再回填输入框让用户二次确认。语音入口与文字对话配置解耦：没有语音模型时只禁用录音并红字说明，键盘仍可用；有语音模型但没有对话模型时可转写并保存原话，聊天请求在模型解析阶段即失败，不发出无效 HTTP。
- 助手 `send()` 先显示并写入用户消息（必要时以首句创建会话），再调用备忘录智能体；成功后只追加一条助手回复，模型失败/超时/未配置时保留界面与 SQLite 中的用户文字，移除空的助手占位并把真实原因交给红色提示。语音识别失败不创建空消息，手动功能不受影响。
- 新建备忘录语音气泡保留实际尺寸/安全区四向拖动、拖动/点按分离与 AI 整理状态，改由同一内存录音+云端转写流程提供文字；`MemoEditorView` 先显示“你说：…”原文，再复用唯一备忘录智能体的 JSON 协议与 `TimeParser` 回填可编辑表单。对话模型不可用时保留转写供手改；只有用户滑动保存后才把原话与整理摘要写入会话历史，未保存表单不产生无效历史消息。

### 云端语音与模型用途验证

- `npm run typecheck` 通过；Vitest 5 共 15 个测试文件、73 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增 `tests/speech.spec.ts`：验证 v11 默认迁移、对话/语音独立默认与用途过滤、首条显式 false 仍自动默认、缺少模型/Key 提示、语音时长/语言设置、以及 `SpeechInputService` 的 multipart WAV/Bearer/URL/可选字段、智谱 30 秒截断、401/空文本/空录音不泄密；验证模型 HTTP 调用前用户原话已写库、成功后仅追加一条回复、网络失败后 SQLite 与 UI 均保留原话且无空气泡。
- 当前环境未安装 JDK/Android SDK，未执行 Java/Gradle 编译；`AudioRecorderPlugin` 的权限、AudioRecord、内存 WAV、自动停止与销毁释放，以及真实模型 Key 的端点连通性与转写质量均由推送后的 GitHub Actions 和用户真机/账号验收。

### APP 图标选择顺序调整

- 保持系统默认图标为蓝色备忘气泡不变；设置页三项预览顺序改为“思维清单、蓝色备忘（默认）、霓虹日程”，默认图标位于中间而不是第一项。
- 三个图标卡片下方分别显示可见名称“思维清单”“蓝色备忘”“霓虹日程”，不再只放在无障碍标签或长按提示里；蓝色备忘的当前选中状态仍由勾选角标表示。

### APP 图标顺序验证

- `npm run typecheck` 通过；默认图标资源与 `DynamicIcon` 的 `default` 选择逻辑保持不变。

### 备忘录时间动态归类、底部栏不透明与原生全屏闹钟

#### 实时时间状态

- 新增 `memoTimeState`：未来 2 小时内为 `upcoming` 呼吸态；到达计划时间后的 60 秒为 `due` 红色常驻态；超过 60 秒转为 `overdue`，状态徽章与颜色立即变化。已完成/普通事项不受影响。
- 备忘录主页每秒更新响应式 `currentTime` 并传给卡片，卡片不再使用组件创建时固定的 `Date.now()`。在任意页面停留时，跨过计划时间立即由闪烁切为常驻红，再跨过 60 秒立即变“已过期”。
- 部署 `crossedMemoTimeBoundary`：跨过 `scheduledAt + 60s` 或 `scheduledAt - 2h` 自动刷新列表与统计，不要求切换标签页。`MemoService.list/getStats` 同样使用 60 秒宽限边界，即将提醒统计包含当前到期分钟，过一分钟才计入已过期并离开“即将提醒”筛选。

#### 底部导航

- 底部导航由半透明 `--glass-bg-strong` 改为完全不透明的主题渐变：浅色 `#eef4ff → #f6f2ff → #eaf8f7`，深色 `#0f172a → #151c32 → #112124`，取消背景穿透；保留边框、圆角与阴影层次，列表文字不再从导航后方透出。

#### Android 闹钟

- 明确平台边界：Android 不允许普通第三方 APP 静默往系统“时钟”应用写入条目，因此 APP 不会声称已添加系统时钟闹钟；备忘录闹钟改由 APP 自己的系统级 AlarmManager + 原生全屏提醒完整承担，并在设置页展示说明。
- 提醒通知渠道声音属性由 `USAGE_NOTIFICATION_EVENT` 改为 `USAGE_ALARM`，使用系统闹钟音量流；四类通知模式（响铃并震动/仅响铃/仅震动/静音）继续生效。
- 通知升级为 `CATEGORY_ALARM`、高优先级、锁屏公开、不可自动消失，并设置 `setFullScreenIntent`；新增 `ReminderAlarmActivity` 原生全屏闹钟页，不需要 WebView/APP 处于前台，显示大号响铃时间、标题、正文和“关闭闹钟”，支持锁屏显示、点亮屏幕、重复触发更新，2 分钟无操作自动关闭。
- Android 14+ 新增 `USE_FULL_SCREEN_INTENT` 权限检测与系统授权入口；闹钟页权限面板增加“全屏闹钟权限未开启”，点击只进入对应权限页。关闭闹钟同时取消通知、后续连续提醒与全屏页面。

### 三项修复验证

- `npm run typecheck` 通过；Vitest 5 共 14 个测试文件、65 个用例全部通过；Vite 8.4.6 生产构建和 Capacitor 9.2.1 同步通过。
- 新增时间测试覆盖：3 小时外普通、2 小时内 upcoming、计划时刻 due、到期后 59,999ms 仍 due、60,000ms 整点 overdue，以及列表/统计在宽限分钟前后由 upcoming 迁移到 overdue。
- 本地无 Android SDK/JDK，未编译 Java；AlarmManager 后台/锁屏触发、全屏 Activity、USAGE_ALARM 音量流和 Android 14+ 全屏权限需由 GitHub Runner 构建后真机验收。

### 备忘录搜索栏移除左侧透明占位

- 按用户最终确认，移除备忘录主页 `TopBar` leading 槽中的 38px 透明占位；搜索框重新直接从页面左侧起点开始，保留 38px 紧凑高度和右侧头像。
- AI 助手、闹钟、便签仍分别保留环形历史、闹钟、完成三个 38×38 前置图标；只有这三个带实际入口的页面在搜索框前显示图标，不再为了等长而给备忘录制造不可见空白。

### 备忘录搜索栏验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、63 个用例全部通过；Vite 8.4.6 生产构建和 Capacitor 9.2.1 同步通过。

### 四主页顶栏几何统一与迷你模型下拉

- 便签搜索栏前移除“完成”文字，改为 38×38、14px 圆角的纯玻璃完成图标按钮，图标 18px；搜索栏顶部 padding 从 12px 调到与其他主页一致的 14px，消除切到便签时的上下跳动。
- AI 助手历史入口由三条横线改为环形历史/时钟图标；闹钟入口继续使用闹钟图标，便签使用完成勾选图标。三者均为 38×38、18px 图标、14px 圆角。
- 备忘录页虽然没有前置功能，仍在 TopBar leading 槽放同宽 38px 透明占位，因此四页搜索框左边起点、右边终点、宽度、38px 高度与头像位置完全一致。
- AI 助手模型入口进一步迷你化：最大宽度 240px、高 30px、品牌图标 20px、字号 11.5px；下拉宽 248px、最大高度 190px、内边距 4px，每个具体模型行约 30px、品牌图标 18px、主字号 11px；刷新按钮缩为 22px。“新对话”也微调到 32px 高以保持其次级控件层级。

### 统一顶栏验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、63 个用例全部通过；Vite 8.4.6 生产构建和 Capacitor 9.2.1 同步通过。
- 四页快速切换时搜索框是否完全静止、三个前置图标视觉大小与迷你模型下拉的触控热区由用户真机复验。

### 分类弹窗聚焦名称与图标选择弹窗

- 新增/编辑分类弹窗移除图标文本输入和颜色选择两个横向栏，也移除重复的分类预览；名称输入框左侧显示当前选中图标，新建分类默认显示 📁。
- 点击当前图标弹出独立的图标选择窗口，内置 72 个工作/学习/生活相关 Emoji，6 列大按钮（每个至少 44px 高、22px Emoji）并在窗口内滚动；第一个 📁 固定为默认图标。
- 点击任意图标即选中并高亮，不再需要手动输入；编辑旧分类若使用自定义图标，会保留该图标并排在默认文件夹之后，不丢旧数据。
- 描述、关键词、启用状态、原分类颜色（编辑时保留、新建使用默认主题色）和保存/删除业务逻辑保持不变。

### 分类图标验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、63 个用例全部通过；Vite 8.4.6 生产构建和 Capacitor 9.2.1 同步通过。
- 选中图标回填并关闭弹窗、图标窗口内部滚动、44px 触控目标和默认文件夹选中态由用户真机确认。

### 即将提醒卡片加深红色呼吸

- 新增主题令牌 `--upcoming-accent` / `--upcoming-surface` / `--upcoming-border` / `--upcoming-glow`：浅色使用 `#d6424f` 与更深的粉红底，深色使用 `#ff7b86` 与更浓暗红底，避免旧版浅粉几乎看不出闪动。
- “即将提醒”统计数字与卡片内“即将提醒”状态徽章改为共用 `--upcoming-accent`，与卡片呼吸色保持同一红色系。
- 卡片呼吸周期从 2 秒缩短为 1 秒；父层红色光晕/外圈由弱到强，内部通过隔离 stacking context 的 `::after` 红色径向渐变叠加，透明度在 5%–38% 间加深，颜色差明显但不影响文字和按钮可读性。
- 动画不使用 `filter` 或 `opacity` 作用于整张卡片，避免改变其后代 fixed 下拉层的包含块；降低动态效果系统设置下呼吸动画关闭。

### 即将提醒呼吸验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、63 个用例全部通过；Vite 8.4.6 生产构建和 Capacitor 9.2.1 同步通过。
- 红色深浅、1 秒节奏与统计数字同色由用户真机视觉确认。

### 分类管理设置界面重做

- 分类列表改成与模型配置一致的紧凑设置行：左侧 38px 分类色块图标、中间名称/状态/单行描述或关键词胶囊、右侧 2×2 轻量文字操作区（↑、↓、编辑、删除）。移除旧版额外白底按钮框、卡片感与窄屏下把整行堆成高列的布局。
- 操作按钮不再使用会被全局 `.row-actions` 覆盖的类名，改用组件独立 `.category-actions/.category-action`，与模型配置的轻量文字动作保持同一视觉；启用/停用、删除颜色均由主题变量驱动，深色模式不再混用白底硬编码。
- 新增/编辑分类弹窗统一为模型配置同规格：70 层级毛玻璃遮罩与 8px blur、440px 最大宽度、22px 圆角、统一标题/输入框/聚焦环/选择项/危险按钮。
- 弹窗顶部新增实时“分类外观预览”：输入名称、图标或颜色时即时显示对应图标色块与分类名，置灰/停用仍可正常识别。
- 新增/编辑弹窗预置 24 个常用 Emoji 图标（工作、学习、家庭、购物、财务、出行、餐饮、运动、健康、目标、提醒、庆祝等），以 8 列紧凑网格展示；点击即选中并同步到输入框与外观预览，当前图标有高亮边框，同时仍保留自定义图标输入。
- 空状态改用玻璃表面圆角卡；删除分类仍保留“转为未分类/转移到其他分类”说明与影响数量，不改变业务规则和分类排序/更新数据通道。

### 分类管理验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、63 个用例全部通过；Vite 8.4.6 生产构建和 Capacitor 9.2.1 同步通过。
- 本次为设置界面结构与样式调整，最终行高、弹窗密度、深色模式与实际触屏点击区域由用户真机复验。

### Android 顶部状态栏工作区预留与深浅色图标

- 在 `MainActivity` 的 edge-to-edge 布局上给原生 `android.R.id.content` 增加 WindowInsets 顶部 padding：取 statusBars 与 displayCutout 的较大值作为不可滚动工作区，WebView 从状态栏下方开始，备忘录/便签长列表滚动到顶部也不会绘制到系统时间、电量图标下面。
- 状态栏预留区使用与页面顶部一致的纯色：浅色 `#EEF4FF`、深色 `#0F172A`；通过 `WindowInsetsControllerCompat` 在浅色主题设置黑色状态栏/导航栏图标（`APPEARANCE_LIGHT_* = true`），深色主题切回白色图标。
- 新增 Capacitor `SystemUi` 原生插件；`preferences.apply()` 解析 light/dark/system 主题后调用 `setTheme`，系统主题变化监听同步重新应用。原生已经预留顶部后，JS 将 CSS `--safe-top` 置 0，避免原生 padding 与 `env(safe-area-inset-top)` 叠加产生双倍空白；Web/浏览器不进原生分支，仍使用 CSS env。
- 该原生 inset 只调整 WebView 顶部；底部导航现有 `--safe-bottom`/`--nav-clearance` 逻辑保持不变。

### 状态栏验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、63 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 当前无本地 Android SDK/JDK，未编译 Java；WindowInsets padding、刘海/挖孔高度、Android 15 edge-to-edge 真机状态栏底色与深浅色图标需由 GitHub Runner 构建后真机复验。

### 未分类卡片下拉与长按拖动排序修复

- 未删除且未分类的备忘录卡片把“未分类”标签改成可点击按钮，带下拉箭头；点击弹出该备忘录分类菜单，只列出当前启用的分类（显示图标、颜色和名称），分类较多时菜单自身滚动，点击外部关闭。有分类的卡片仍显示原分类标签。
- 选中分类后调用 `memoStore.updateMemo(id, { categoryId })`，沿用现有分类校验与刷新；保存中标签显示“保存中…”防重复，成功后卡片更新分类，在“未分类”筛选下自然移出，在对应分类筛选下出现。
- 分类按钮、菜单项和关闭层全部 `pointerdown.stop/click.stop`，不会进入详情页或触发长按排序；菜单在卡片之上使用不透明主题渐变并提高打开卡片层级。
- 修复长按 0.6 秒后卡片变小、无法拖动排序：原实现把原生 `PointerEvent` 存进 600ms 定时器，回调时 `currentTarget` 已失效，导致 pointer capture 未建立，手指移出卡片即丢失移动/抬起事件。
- 现在 pointerdown 当次立即记录当前卡片并 `setPointerCapture`，同时在 window 上挂载 `pointermove/pointerup/pointercancel`，移出原卡片后仍持续拖动且可正确落点。
- 拖动开始前记录每张卡片未变换时的垂直中心作为固定落点坐标，拖动卡片的跟随位移不再干扰 drop index；同时给备忘录 RouterLink 和拖动手柄设置 `draggable=false`、`dragstart.prevent`、`contextmenu.prevent`，禁用桌面/长按原生链接拖拽与菜单。
- 移除 `.memo-card.dragging` 的 `scale(.985)` 与低透明度缩小态，改为保持原尺寸、轻微上浮 `translateY + scale(1.015)`、抬高层级和阴影；落点卡片显示高亮边框。便签列表共用同一 composable，同步获得同样修复并取消缩小的 dragging 态。

### 分类下拉与拖动验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、63 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 分类更新复用已有 memo update 分类校验测试；长按排序涉及真实触屏 pointer capture、600ms 长按、跨卡片移动、松手落点和滚动抑制，需在 Android 真机复验。

### 备忘录卡片闹钟开关与全局闹钟配置

#### 卡片闹钟

- 备忘录待办卡片右下角从左到右改为文字“完成/重启”胶囊、小喇叭按钮、删除按钮；喇叭位于完成和删除之间，不改变完成、删除或详情跳转行为，并用 `pointerdown.stop` 避免长按排序/点击冒泡。
- 喇叭状态来自真实 `reminder.status`：`scheduled` 显示琥珀色声波，表示闹钟已开启；无提醒、已取消或注册失败显示带斜线的小喇叭，表示当前未开启；点击处理中禁用防重复。
- 点击开启会先检查备忘录计划时间必须在未来，并调用 `ReminderService.schedule` 注册原生闹钟；点击关闭调用 `cancelByMemoId`，同时取消 AlarmManager、后续连续提醒和当前通知。关闭后状态为 `cancelled`，闹钟主列表因仅显示未删除备忘录的 `scheduled/failed` 有效项而立即隐藏；从卡片再次开启后重新显示。
- 已完成/回收站卡片不显示喇叭；无计划时间的待办可看到关闭态喇叭，点击会提示先设置未来计划时间，不会假装开启成功。

#### 全局闹钟设置

- 设置列表新增“闹钟设置”（位于外观与布局后、APP 图标前，保持 APP 图标仍为倒数第三/统计前）。配置持久化到 SQLite `app_settings` 的 `alarm.settings.v1`，随现有备份迁移，无需新增表。
- 新增 `DefaultAlarmSettingsService`，默认值保持原有行为：默认开启、响铃并震动、响一次、多次间隔 5 分钟。可配置：
  - 新建定时备忘录默认开启/默认关闭；
  - 提醒方式：响铃并震动、仅响铃、仅震动、静音通知；
  - 响铃次数：1 次或连续 3 次后停止；
  - 连续三次的间隔：1/3/5/10 分钟。
- 默认开关接入手动新建、语音整理和 AI 创建：关闭时手动选择时间不自动勾选提醒，语音/AI 定时备忘录保留计划时间但不注册闹钟，AI 回复明确“已按默认设置关闭闹钟”；仍可在卡片喇叭或编辑页手动开启。
- 保存设置后调用 `ReminderService.reconfigureScheduled`，把新的声音/震动/次数/间隔重新注册到所有未删除且未来有效的现有闹钟，并返回成功/需检查权限数量；新开启和后续 reconcile 的闹钟也使用当前配置。
- Android 原生提醒新增 4 个按提醒方式区分的通知渠道（响铃并震动、仅响铃、仅震动、静音），`DynamicIcon`/提醒插件注册时写入 `ringCount`、`intervalMs`、`soundEnabled`、`vibrateEnabled` 与原始触发时间。
- `ReminderReceiver` 使用原生 AlarmManager 调度后续两次：第一次到点立即通知，间隔到期再通知第二次、第三次；最终一次才回传 `triggered` ID，随后一次性闹钟进入历史，周期重复闹钟从原始触发时间推进到下一周期并重置次数。重启恢复读取并保留相同次数/间隔/声音配置，取消会清除所有后续提醒。

### 闹钟配置验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、63 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增测试验证全局默认关闭会阻止 AI 定时备忘录自动注册闹钟且保留备忘录；卡片 toggle 开启后备忘录状态为 scheduled 并出现在有效闹钟列表，关闭后为 cancelled 且从主列表消失；连续三次 + 仅震动 + 3 分钟间隔会向原生桥传入 ringCount=3、intervalMs=180000、soundEnabled=false、vibrateEnabled=true。
- 本地没有 Android SDK/JDK，未运行 Java 编译；三次连续原生调度、四类通知渠道实际声音/震动、锁屏/后台状态及保存设置后重注册由 GitHub Runner 与真机验收。

### 四个主页统一 38px 紧凑搜索栏

- 备忘录、AI 助手、提醒/闹钟、便签四个主页的 `TopBar` 全部启用便签同款 compact 规格：搜索框 38px 高、19px 圆角、13px 输入字号，头像 38px（内部头像 34px），搜索栏左右间距与下边距同步收紧。
- AI 助手历史入口和闹钟“已提醒”入口从 44px 缩小为 38px，图标 20px→18px，圆角 16px→14px，与便签搜索栏前的完成入口同高；备忘录页没有 leading 图标，直接使用紧凑搜索框和头像。
- 三处页面原有顶部功能、历史和模型入口顺序不变，只调整统一高度与内边距，不修改搜索逻辑或路由。

### 紧凑搜索栏验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、60 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 本次为共享 `TopBar` 与两个 leading 图标尺寸调整，最终各页面在真机上的垂直对齐与触屏热区由用户复验。

### AI 历史与模型下拉统一为不透明主题渐变

- AI 助手历史浮层从 97% 半透明毛玻璃改为完全不透明渐变：浅色 `#eef4ff → #f6f2ff → #eaf8f7`，深色 `#0f172a → #151c32 → #112124`，同时移除 backdrop blur；背景与页面渐变同色系，不是纯白。
- 模型下拉浮层去掉半透明玻璃底和纯白底，使用与历史浮层完全相同的不透明主题渐变；浅色/深色分别匹配。
- 模型下拉宽度缩到约 280px，最大高度从 340px 压缩到 240px（且不超过视口高度 40%），仍保留纵向滚动、刷新图标和具体模型选项。

### 不透明渐变验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、60 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 本次为 AI 助手局部颜色、背景与尺寸调整，不更改浮层定位、点击外部关闭或模型选择逻辑；最终色彩与下拉可滚动高度由真机确认。

### 设置页 APP 图标入口位置与视觉预览

- “APP 图标设置”从外观布局后移到设置列表倒数第三项，紧邻“统计功能”之前；当前顺序为 …模型配置、智能体设置、APP 图标设置、统计功能、权限检查。
- 设置列表不再用通用 ✨ 表达 APP 图标，直接显示当前选用图标的真实缩略图；在图标页切换后，该缩略图即时更新，并在本地记住当前预览样式。
- APP 图标设置页改为三列真实图标网格，只展示默认图标和两个候选图标本身；不再用“蓝色备忘 / 思维清单 / 霓虹日程”等文字代替图标。当前选中项用描边与勾选角标表达，无障碍名称仅用于读屏和长按提示。

### APP 图标入口验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、60 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 三套预览使用 Android 实际 launcher 资源同步到 Web 资源目录，切换仍调用既有 `DynamicIcon` 原生插件；真机桌面图标刷新与设置列表实时缩略图由用户复验。

### 卡片完成操作改为文字按钮

- 便签普通卡片的完成操作由勾选图标改为绿色“完成”文字胶囊，与“置顶/已置顶”文字操作风格一致；右下角删除继续使用图标，标题时间与紧凑高度不变。
- 备忘录卡片右下角删除按钮左侧由勾选图标改为文字胶囊：待办显示“完成”，已完成显示“重启”，处理中显示“完成中…/重启中…”。按钮仍在删除按钮正左侧、同一底边，元信息右侧留白扩到 96px 避免遮挡。
- 两处卡片上的完成操作现在都直接显示文字；便签搜索栏前与备忘录顶部已有的文字入口保持原状。

### 卡片文字按钮验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、60 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 本次为按钮文案/尺寸/间距调整，类型检查、构建与真机触屏命中由用户复验；业务完成、重启、提醒取消和统计迁移逻辑未改。

### 便签完成流、闹钟真实历史与具体模型选择

#### 便签

- 便签的“归档”交互统一改成语义更直接的“完成”：搜索栏前新增带勾选圆环的“完成”入口，点击打开覆盖式毛玻璃面板展示已完成便签；主列表和页面位置保持不变，点击面板外任意区域、关闭按钮、返回键或绿色“重启”后退出/处理。
- 普通便签卡片操作改为“文字置顶／已置顶 + 完成勾选图标 + 删除图标”；点击完成后便签从普通列表移入已完成面板。已完成便签不显示置顶，只显示绿色“重启”文字按钮与删除图标；“重启”将便签移回普通列表。
- 便签详情页对应操作文案改为“完成便签／重启”。搜索栏前完成按钮、右下角悬浮加号、已完成面板的尺寸、圆角、阴影和毛玻璃渐变均与备忘录/ AI 助手现有语言统一。
- 移除顶部大号“归档 / 新便签”工具条；新便签改为与备忘录页相同位置的右下角 58px 圆形悬浮加号。
- AI 助手历史修复点击空白关闭：透明关闭层改为 `position: fixed; inset: 0` 并使用 `pointerdown.stop`，覆盖整个视口；暗化/半透明背景仍不绘制。便签已完成面板与闹钟历史使用同样的点击外部关闭机制。

#### 闹钟

- `reminder.list()` 默认只返回 `memo.deleted_at IS NULL` 且状态为 `scheduled` / `failed` 的有效闹钟；删除、完成、取消或已触发的记录不占主列表，恢复备忘录且计划时间仍在未来时由现有 `reconcile`/恢复流程重新注册后再次显示。显式按状态查询仍可用于内部状态处理，但同样排除已删除备忘录。
- 数据库迁移 v10 新增 `reminder_fires` 真实触发历史表，保存提醒 ID、备忘录 ID、当时标题/内容快照、原计划触发时间、实际回传记录时间与重复规则，并对 `(reminder_id, scheduled_at)` 唯一去重；升级时把旧版 `status='triggered'` 记录回填为历史。备份表顺序同步加入该表。
- `syncTriggered()` 收到原生真实触发 ID 后先写触发历史，再更新提醒状态：一次性提醒标为 `triggered` 并从主列表移入历史；重复提醒记录本次实际触发后照常推进到下一次未来时间。未收到原生触发回传的提醒不会出现在“已提醒”中。
- 闹钟页搜索栏前新增闹钟图标入口，点击弹出与 AI 助手历史一致的左侧毛玻璃浮层；浮层只列出 `reminder_fires`，按实际计划响铃时间倒序显示标题、响铃时间与一次/重复类型，支持独立滚动、关闭按钮和点击外部关闭。

#### AI 助手与模型配置

- AI 助手模型切换从“已配置厂商记录”改为“具体模型列表”：每个已启用厂商的预设/在线刷新结果展开为 `flash`、`pro`、`chat` 等具体模型项，保留品牌图标、厂商名、默认/未配置 Key 标识和当前勾选态。
- 选择具体模型会更新对应 `ai_models.model_name` 并将唯一备忘录智能体绑定到该厂商，后续 `ChatService` 与会话快照使用真实选择的模型名；不会另建智能体或绕过现有参数协议。
- 模型入口卡片缩小到 34px 高，使用 24px 品牌图标和单行具体模型名；下拉宽度缩小到约 300px、最大高度 340px、单行约 34px，模型较多时纵向滚动，避免专业设置式的大卡片占满屏幕。
- 下拉标题栏右侧新增刷新图标；首次打开下拉时对已有 API Key 的厂商后台拉取一次，刷新图标可随时强制刷新全部厂商列表。加载时图标旋转，失败/未配置 Key 的说明只显示在下拉底部小字中，不写入全局模型错误，不影响正在进行的聊天。
- 模型配置页打开后也会自动刷新已有 Key 的厂商模型列表，不再必须手动点“刷新模型”才能看到完整下拉；保留手动刷新按钮，并给请求增加 10 秒 AbortController 超时与 `no-store`。该网络请求只读取 `/models` 目录，不修改聊天模型绑定或当前对话。

### 验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、60 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增/扩展测试覆盖迁移 v10 `reminder_fires` 结构；删除备忘录后主列表隐藏、恢复并 reconcile 后重新显示；一次性触发同时写历史并从主列表移除；重复提醒推进下次时间且保留本次真实历史；刷新具体模型目录后选择 `model-pro`，确认数据库模型名、智能体绑定、`ChatService` 返回模型与最终 HTTP 请求 `model` 字段均为所选模型。
- 便签完成面板、各浮层点击外部关闭、绿色重启按钮、紧凑便签卡片、AI 模型小卡片与下拉滚动属于触屏/动画体验，最终视觉与点击热区由用户真机确认；当前环境未安装本地 Android SDK/JDK，未执行 Gradle 构建。

### 便签紧凑布局、卡片文字操作与 AI 历史浮层

- 便签页顶部搜索栏启用紧凑模式：搜索框与头像从 44px 降到 38px，圆角、图标字号和搜索栏下间距同步缩小；工具栏“归档”和“新便签”从 54px 大按钮改成 34px 小胶囊。
- 左上角归档入口改用三横线图标并保持“归档”文字；点击进入归档视图后按钮呈激活态，再次点击回到普通便签。
- “新便签”改为与 AI 助手“新对话”相近的小号入口：去掉实心大圆形加号底，使用 15px 加号线条 + “新便签”三个字，毛玻璃胶囊背景与描边随主题变化。
- 普通便签卡片把原图钉图标改成类似备忘录“置顶”的文字胶囊，显示“置顶/已置顶”；归档、删除继续保留 27px 图标按钮。卡片点击、长按排序与按钮通过事件隔离，点操作不打开编辑。
- 进入归档后，便签卡片不再显示置顶与归档图标，只显示绿色“返回”文字按钮（移除归档并回到普通便签）和右侧删除图标；两者均阻止 pointerdown 冒泡，避免误触排序。
- 便签卡片整体压缩：上下内边距从 15px 改为 10px、圆角从 22px 改为 18px、卡片间距 11px→8px，标题 15px、摘要 12.5px，操作按钮 27px。每张卡片标题同一行右侧显示 `MM-DD HH:mm` 更新时间，不额外增加一行高度；标题过长省略，时间保持可见。
- AI 助手历史从“挤压主内容”改回左侧直接弹出：抽屉使用绝对定位覆盖在对话之上，`.assistant-main` 始终占满原宽度，因此聊天消息、输入栏和滚动位置都不再随历史开关变化。
- 历史浮层不再使用纯白/高对比白底，改为与 APP 页面背景同色系的浅色/深色三色渐变，并保持 97% 高不透明度与毛玻璃 blur/saturate；保留细长最近会话条目、时间、当前圆点和独立滚动。浮层外只保留透明点击关闭层，不再绘制半透明蒙层。

### 紧凑便签与历史浮层验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、58 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 本次主要为触屏布局与动画调整：38px 搜索栏、34px 工具胶囊、约 60px 的便签卡片、归档绿色返回态、标题右侧时间及历史毛玻璃浮层的实际观感与点击热区由用户真机确认；代码不改变便签数据结构和归档语义。

### 备忘录卡片快捷完成按钮

- 在备忘录卡片右下角删除按钮正左侧新增 29×29 的圆角完成按钮，与删除按钮同高同列间距；空圆角对勾表示待完成，绿色实心对勾表示已完成，操作中显示旋转进度并禁用重复点击。
- 完成按钮放在 `RouterLink` 卡片内部但使用 `pointerdown.stop` 与 `click.prevent.stop`，点击只更新状态，不进入详情页，也不会触发卡片长按排序；删除按钮同步阻止 pointerdown 冒泡，避免长按按钮误入排序。
- 待办点击完成调用 `memoStore.completeMemo`：写入 `completed_at`、取消对应原生提醒、刷新列表与全页统计。卡片立即从当前待办视图移出，“已完成”统计值加一并进入已完成视图；查看已完成卡片时按钮显示实心勾，再点可调用 `reopenMemo` 重新打开并回到待办统计，未来计划时间仍按现有规则恢复提醒。
- 切换到“已完成”分类后，卡片顶部原“置顶”位置改为“重启”文字按钮；点击与底部实心勾一样调用 `reopenMemo`，处理中显示“重启中…”，完成后事项回到待办并恢复未来提醒。待办卡片顶部仍为“置顶”，不会出现“重启”。
- 卡片元信息右侧留白从单按钮的 34px 扩展到 70px，避免新按钮和删除按钮遮挡分类、时间等文字；删除/回收站卡片不显示完成按钮。

### 快捷完成验证

- `npm run typecheck` 通过；Vitest 5 共 13 个测试文件、58 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增 store 集成测试：两个事项中一条预先完成时待办列表只显示未完成项且统计 completed=1；完成另一条后待办清空、completed=2、已完成视图包含两条；重新打开后 completed 回到 1、allPending 回到 1 且已完成视图只剩原完成项。按钮位置、触屏点击热区与勾选视觉由用户真机确认。

### 提示词远程更新与历史会话挤压抽屉

- 新增 `DefaultPromptRemoteService`：远程配置、最近一次成功缓存和每次拉取状态都存入 SQLite `app_settings`，随现有备份一起迁移，不增加数据库表或列。
- “智能体设置”新增远程提示词卡片：可启用/关闭、填写 GitHub Raw 或其他 HTTPS 文件地址、填写可选国内代理前缀，并可手动“立即拉取”。手动保存启用配置后会立即尝试一次；后台拉取成功或失败只更新卡片内的版本/时间记录，不弹窗、不打断当前页面。
- APP 冷启动以及 Android 回到前台时在后台调用远程同步；15 秒内重复触发会去重，同一时刻只存在一个拉取请求。应用启动不等网络结果，断网不会阻塞本地功能。
- 远程文件支持结构化 JSON（`version` / `updatedAt` / `prompt`）与纯文本或 Markdown；JSON 格式错误、缺少 `prompt`、空文件、超过 20,000 字符或非成功 HTTP 状态都会记录失败原因并保留兜底。仓库新增可直接修改发布的 [远程提示词文件](prompts/memo-agent.json) 与格式说明 [prompts/README.md](prompts/README.md)。
- 兜底顺序为“启用且已缓存的最近成功远程版本 → 本地自定义提示词 → APP 内置默认提示词”。关闭远程拉取立即回到本地提示词；远程更新失败不会删除上一次成功缓存。`PromptService.getEffective` 统一给聊天、语音整理、提示词预览和会话快照供值。
- 远程内容只进入 `buildAssistantSystemPrompt` 的可编辑个性段；APP 固定操作协议仍排在最前且优先级更高。远程提示词不能取消 JSON schema、禁止时间戳、UUID 幂等、回读校验或数据库边界。
- 远程地址与代理必须是 HTTPS（本地开发 localhost 例外）；代理支持直接前缀拼接和 `{url}` 占位模板。不保存 GitHub Token，私有仓库应改为公开 Raw 或自建 HTTPS 文件。
- AI 助手历史改为从左侧展开的独立抽屉，抽屉以 flex 兄弟节点挤压聊天主区域向右收缩，不再使用全屏半透明遮罩或悬浮大卡片。桌面宽屏抽屉最多 320px，手机占聊天区宽度约 62%，可随时关闭或选择会话后自动收起。
- 历史标题压缩为“最近会话 + 数量”，条目改成约 38px 高的细长单行：当前会话小圆点 + 标题省略 + 右侧短时间，去掉大圆角卡片和箭头；列表仍保持原生纵向滚动。

### 远程提示词与历史抽屉验证

- `npm run typecheck` 通过；Vitest 5 共 12 个测试文件、57 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增测试覆盖 HTTPS 配置校验、代理拼接与 `{url}` 模板、JSON/Markdown 解析、JSON 损坏失败、未配置时不发请求、成功拉取记录版本/文件时间/拉取时间、代理 URL 实际请求、后续网络失败保留上次成功版本，以及 `ChatService` 实际使用远程个性提示词同时保留固定 APP 协议。
- 历史抽屉挤压动画、窄屏压缩比例、条目触屏滚动与不同主题下的对比度由用户真机复验；当前环境未安装本地 Android SDK/JDK，未执行 Gradle 构建。

### 真机点击时系统方形高亮清理

- 真机 Android WebView 会对链接、按钮等可点击元素直接绘制 `-webkit-tap-highlight-color` 默认高亮，覆盖在现有毛玻璃卡片上时表现为点击瞬间出现方形或矩形底色；桌面模拟器和部分 WebView 调试环境不一定复现。
- 全局 `*` 规则现在直接写入透明点击高亮，不再依赖 `body` 的继承；这层规则覆盖底部导航 `RouterLink`、备忘录卡片、设置行、模型选项、语音按钮以及 `role="button"` 的便签行，避免 WebView 的 UA 样式重新带回默认方块。现有 `:active` 缩放、选中态和毛玻璃背景保持原样。
- 对鼠标/触摸点击后产生的非键盘焦点移除浏览器默认 `outline`；`:focus-visible` 的键盘无障碍焦点环仍然保留。

### 点击高亮验证

- `npm run typecheck`、11 个测试文件 52 个用例、Vite 8.4.6 生产构建和 Capacitor 9.2.1 同步通过。系统默认点击高亮属于 Android WebView 真机绘制行为，最终触感与是否仍有厂商特定按压效果由用户真机复验。

### AI 助手模型切换、不可用提示与模型品牌图标

- AI 助手页移除页内“AI 助手”标题；三横线历史入口移动到顶部搜索栏之前，与搜索框、头像保持同一行。历史面板仍从左侧下拉并独立滚动，点击历史或新对话时自动收起模型菜单。
- 原“历史 + AI 助手”标题位置改为图标 + 文字的模型切换器：显示当前模型的品牌图标、配置名称和具体模型名；点击展开已启用模型列表，可查看默认模型、未配置 Key 标识和当前勾选状态，选择后立即收起。无可用模型时提供“前往模型配置”入口，并直接打开设置的模型配置分区。
- 模型切换持久化到唯一 `builtin-general`“备忘录智能体”的 `model_id`，不是第二个智能体或临时路由；下一轮 `ChatService` 实际使用切换后的模型，新建历史会话继续记录真实使用的模型快照。设置中的“智能体设置”模型绑定与助手页保持同一来源。
- 新增 AI 可用性状态：没有任何已启用模型时显示“模型未配置”；当前模型缺少 API Key 时显示对应模型名称与“未配置 API Key”；调用时返回模型/网络/协议错误时显示“AI 功能暂不可用”。三类提示均为红色警示，并明确告诉用户仍可手动添加备忘录；配置缺失时发送、键盘/语音切换与语音输入禁用，避免无效请求。
- 设置入口“大模型配置”和模型管理页标题统一改为“模型配置”。添加/编辑模型弹窗不再使用 emoji 下拉，而是三列（窄屏两列）可滚动的品牌图标网格；当前选中品牌有高亮边框。
- 下载并打包用户提供的 27 个 Lobe Icons SVG：DeepSeek、通义千问、豆包、Kimi、Moonshot、智谱、ChatGLM、智谱清言、百度、腾讯混元、腾讯元宝、MiniMax、百川、Yi、BAAI、天工、阿里云百炼、火山引擎、SenseNova、阶跃星辰、可灵、LongCat、CodeGeeX、CogView、CogVideo、GLM-V、Z.ai。彩色图标与单色图标保持上游文件名，新增通用 `ModelBrandIcon` 在有图时显示品牌 SVG，无图时回退名称首字。
- 模型配置预设扩展了上述品牌入口，保留 DeepSeek、通义千问、豆包、Kimi、智谱、MiniMax、硅基流动的既有预设与模型列表；已有稳定模型列表的厂商可直接选择，其他厂商或产品入口允许手动填写模型/接入点 ID，并在高级设置中显示/修改 OpenAI 兼容地址。对无公开固定兼容地址或非文本对话定位的品牌，界面说明需要自有兼容网关，不假装官方已提供可用聊天接口；硅基流动因未提供对应 SVG 使用通用首字图标。
- 模型行与 AI 助手切换菜单通过“名称优先、模型 ID 次之、Base URL 最后”识别品牌图标；这使 Kimi 彩色与 Moonshot 单色、通义千问与阿里云百炼、豆包与火山引擎等共享接口但使用不同品牌图标的入口仍能保持正确显示，旧模型数据无需迁移。

### 模型切换与图标验证

- `npm run typecheck` 通过；Vitest 5 共 11 个测试文件、52 个用例全部通过；Vite 8.4.6 生产构建通过，27 个 SVG 均进入构建产物；Capacitor 9.2.1 `cap sync android` 成功。
- 新增测试验证 27 个图标 ID 唯一且 URL 有效、所有预设引用的图标都存在、Kimi/Moonshot 与按 Base URL 回退能映射到对应品牌；模型未配置、缺少 Key、运行时模型失败和普通本地保存错误会得到正确区分，所有 AI 不可用提示均包含“仍可手动添加备忘录”。
- 新增集成测试验证助手 store 初始化默认模型与 Key 状态、`selectModel` 更新唯一智能体绑定，以及随后 `ChatService.send` 返回并实际使用所选模型。页面布局、红字间距、下拉菜单与图标清晰度需由用户在真机确认。

### APP 图标、语音气泡拖动与语音输入链路修复

- APP 图标改为用户提供的三套资源：第二张蓝色备忘气泡为默认图标，第一张思维清单与第三张霓虹日程为候选。各密度同时生成 legacy PNG 与带透明安全留白的自适应前景，API 26+ 使用 `mipmap-anydpi-v26` 自适应声明。
- 动态图标只暴露“默认 · 蓝色备忘”“候选 · 思维清单”“候选 · 霓虹日程”三项；旧版深蓝/海洋/薄荷/紫罗兰/落日 alias 保留用于升级兼容但禁用并统一映射到新资源。旧版已选图标在插件加载时迁移到默认样式，避免升级后桌面入口丢失。
- 修复手动新建备忘录页语音气泡“只能拖动一点”：手势不再因进入聆听状态被锁死，拖动由独立 pointer 手势接管并捕获到气泡，超过 6px 才进入拖动，因此聆听中也可从屏幕一侧拖到另一侧。边界改为读取气泡实际宽高、可视视口与四向安全区，不再使用固定 34px 小范围；旋转或软键盘改变视口时只重新约束，不主动改写已保存位置。
- 语音气泡改为明确的点按交互：点按开始、再次点按结束；拖动与点按分离，拖动结束只保存位置，不误启动或结束识别。聆听时实时显示最近识别文字，结束后释放监听并在无内容时给出明确提示。助手语音输入同样支持实时回填和点按结束，识别完成后切回可编辑键盘输入框，由用户确认发送。
- 语音明确为输入能力，不是第二个智能体。设置中仍只有“备忘录智能体”一个可配置智能体；系统 `SpeechRecognizer` 负责语音转文字，备忘录智能体只接收识别后的文本。默认只把短文本交给现有 OpenAI 兼容模型，不上传原始音频。
- 原生语音插件补齐 Capacitor 麦克风权限声明与运行时申请/拒绝回调；Manifest 增加 Android 11+ `RecognitionService` 查询可见性；启动前检查系统识别服务是否可用并返回可操作的中文错误。配置中文 `zh-CN`、自由口语模型、最多 3 个候选和实时部分结果。
- 原生识别补齐监听生命周期：`partialResult` 事件实时回传；点按结束调用 `stopListening()`，1.8 秒无最终回调时用已有部分转写收尾；最长 30 秒安全超时；销毁或异常均清理识别器与 Handler，避免 Promise 永久挂起。桥接层在 `finally` 移除监听，并处理“监听器尚未注册就点按结束”的竞态。
- 新建备忘录语音整理改为复用聊天同一份 `buildAssistantSystemPrompt`、`parseAssistantPlan` 与 `TimeParser`，不再维护第二套提取提示词或旧 JSON 字段。输出回填标题、正文、备注、分类、优先级、计划时间、重复规则和可编辑表单，不自动保存；未配置模型/密钥或模型回复不合法时保留转写作为标题与正文并给出警告。

### 图标、拖动与语音验证

- `npm run typecheck` 通过；Vitest 5 共 10 个测试文件、49 个用例全部通过；Vite 8.4.6 生产构建通过；Capacitor 9.2.1 `cap sync android` 成功。
- 新增测试验证气泡可到视口四边、遵守安全区和极小视口居中；语音整理请求只含系统与转写两条文字消息、不含音频字段，提示词含单一智能体操作协议与真实分类，结果正确回填分类/时间/提醒，模型不可用时保留转写且不抛到表单。
- 当前环境仍未安装本地 JDK/Android SDK，未执行 Gradle 构建；Java 原生语音插件与 Android 图标资源的编译、权限弹窗、厂商语音服务、实时文字、点按结束、真实图标切换和升级迁移由 GitHub Runner 与用户真机复验。

### “备忘录智能体”命名与智能体设置说明优化

- 唯一智能体的运行时名称由“备忘录助手”统一改为“备忘录智能体”；启动初始化会自动更新规范记录 `builtin-general` 的名称、默认提示词与个性化提示词角色说明，历史会话快照保持原样用于溯源。
- 设置列表入口由“备忘录助手”改为“智能体设置”，进入后的页面标题同样显示“智能体设置”。
- 配置页顶部卡片标题改为“备忘录智能体”，说明收敛为职责和工作流程：负责区分备忘录/便签、提取参数、缺信息追问、取消或查询时结合真实事项；流程为“说明需求 → 提取参数 → 校验或追问 → 执行操作 → 核对并回复结果”。
- 页面内部“助手提示词”“助手配置”等文案统一为“智能体提示词”“智能体设置”，默认提示词与最终提示词的只读分段标题同步改名。

### 命名调整验证

- `npm run typecheck` 通过；9 个测试文件、45 个用例全部通过；Vite 8.4.6 生产构建通过。
- 测试断言同步为运行时名称“备忘录智能体”，确认单智能体初始化、默认提示词和预览均使用新名称。

### 对话时间、历史记录入口与便签工具栏优化

- AI 助手每条用户/AI 消息上方显示本地日期时间（精确到分钟），新消息使用入队时间，历史消息恢复 SQLite 中的原始 `createdAt`，语音备忘录生成的会话同样带时间戳，便于后续溯源。
- AI 助手标题左侧新增三横线历史入口，点击后从左侧下拉显示历史会话面板；面板固定最大高度并独立纵向滚动，适合大量历史记录。每条历史显示会话标题、创建日期时间和当前会话高亮。
- “新对话”按钮前增加加号图标；点击后清空当前界面并开始空白会话，旧会话保留在 SQLite 历史记录中，不会删除消息或重新加载旧会话。历史面板可直接切回任意已有会话，也可点击遮罩或关闭按钮收起。
- 便签工具栏调换按钮：左侧为归档盒图标 + “归档”（归档视图中显示“返回”），右侧为圆形加号 + “新建便签”，方便右手直接操作新建入口。

### 界面优化验证

- `npm run typecheck` 通过；9 个测试文件、45 个用例全部通过；Vite 8.4.6 生产构建通过。
- 新增测试验证历史会话切换恢复消息时间戳、新对话清空界面但保留数据库历史记录。历史面板滚动与按钮位置需在真机触屏复验。

### 取消事项的语义匹配、时段过滤与批量选择

- 删除/查询意图下，APP 会把当前未完成备忘录与便签的真实标题、类型和计划时间作为只读上下文交给模型；模型先做语义匹配，再把匹配到的原标题原样放入 `target.terms`。例如用户说“下午饭局取消/下午吃饭取消”，模型可看到原标题“去吃饭”并返回该标题词，APP 仍用真实记录校验，不把 UUID 交给模型。
- 删除与查询协议新增 `target.terms` 同义词/原题词数组和 `target.period` 模糊时段（morning/noon/afternoon/evening）。APP 对关键词取并集匹配，并保留少量常见同义词作为模型未返回原标题时的兜底；不同字面表达不再直接判为找不到。
- APP 同时从用户原话提取模糊时段：下午只匹配 12:00–17:59，晚上匹配 18:00 之后，上午匹配 05:00–11:59。两条标题相同但时间不同的“去吃饭”，用户说“下午吃饭取消”时优先收敛到下午那条，不再无差别列出全部。
- 候选协议新增 `candidate_indexes` 多选数组。用户说“都取消了/全部删除/两个都取消/一起删掉”时，APP 直接从已持久化的候选 UUID 列表选择全部并批量软删除、取消各自原生提醒；不再回复“一次只能取消一条”。
- 批量确认增加确定性兜底：即使模型错误地返回闲聊或“只能取消一条”，只要存在待选择候选且用户明确表达取消全部，APP 也会按候选列表执行多选删除并回读每条结果。
- 多条候选提示更新为“请告诉我要取消哪一条，或直接回复都取消”，对部分序号多选则只处理用户选中的候选。

### 语义匹配与批量选择验证

- `npm run typecheck` 通过；9 个测试文件、44 个用例全部通过；生产构建与 Capacitor 同步保持通过。
- 新增测试覆盖真实标题进入模型上下文、同日两条“去吃饭”仅下午时段命中、无时段限定返回多候选、模型误判时“都取消了”仍批量删除全部，以及 `terms/period/candidate_indexes` 协议解析。

### Android SDK 37 云端安装修复

- Google 官方仓库将 API 37 平台登记为 `platforms;android-37.0`，此前工作流使用不存在的 `platforms;android-37`，导致 GitHub Actions 的 `sdkmanager` 报 `Failed to find package`。
- 云端安装组件改为 `platforms;android-37.0` 与 `build-tools;37.0.0`，继续使用 AGP 9.4.1 的 `compileSdk = 37` / `targetSdk = 37`。
- 许可证确认命令抑制 `yes` 在 `sdkmanager` 正常退出后的 Broken pipe 噪声，不再把正常管道关闭显示成构建错误旁边的大量日志。

### 闹钟权限、原生注册与提醒列表全链路修复

- 修复闹钟页权限入口：不再用一个提示连续打开通知、精确闹钟和电池优化三个页面。通知权限与精确闹钟权限作为必需项分别展示、点哪项只打开哪项；忽略电池优化改为可选建议项，不再因为未加入白名单就一直显示“部分权限未开启”。
- 通知权限检测同时校验 Android 13+ `POST_NOTIFICATIONS` 运行时授权与系统通知总开关；申请时优先弹出系统运行时授权，拒绝后再进入应用通知设置。补齐 `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` Manifest 权限并为电池优化页面提供回退设置入口。
- 原生注册不再假装成功：缺少通知权限、精确闹钟权限或提醒时间已过去时 `NativeReminder.schedule` 明确拒绝；不再在缺少精确闹钟权限时静默降级为不精确闹钟。成功时返回并保存 `notificationId`，失败时 SQLite 保留 `failed` 状态供后续重试。
- 新建备忘录默认自动提醒：手动新建选择计划时间后自动勾选“开启原生提醒”，仍可手动取消；语音整理出计划时间时也默认开启。提醒注册失败不回滚已保存备忘录，而是进入详情页明确提示“备忘录已保存但提醒未注册”，避免误以为保存失败后重复创建。
- 手动与 AI 创建的有时间备忘录都会在写入校验后调用 `ReminderService` 注册原生闹钟；AI 回复由真实结果显示“提醒已开启”或具体注册失败原因。删除、完成备忘录会取消原生提醒，恢复或重新打开未来事项会重新注册，AI 删除同样清理提醒。
- 闹钟页打开、从系统设置返回或应用恢复可见时执行 `ReminderService.reconcile()`：为旧的未来定时备忘录补建缺失提醒，重试 `failed` 提醒，并重新注册 `scheduled` 的原生任务；过去、已删除、已完成或用户明确取消的提醒不会被补回。
- 修复触发状态回传：原生接收器改为写字符串集合 `triggered`，插件同时兼容旧版 `triggered:<id>` 布尔键；`syncTriggered()` 能真正把一次性提醒更新为“已触发”并清空原生队列。重复提醒触发后按原计划时间推进到下一次未来时刻并保持“待提醒”，避免跨过触发点后永久失效。
- 修复重启/时间变更恢复：重复提醒即使原触发时间已过去，也会从原计划时间逐步推进到下一次未来时间并持久化；精确权限不可用时使用可用的降级调度避免广播崩溃。
- 补齐提醒通知 ID 写回、失败记录字段完整更新、提醒时间必须为未来值，以及同毫秒多条操作时按插入顺序选择最近一次撤销的稳定性问题。

### 闹钟链路验证

- `npm run typecheck` 通过；9 个测试文件、42 个用例全部通过；Vite 8.4.6 生产构建与 Capacitor 9.2.1 同步通过。
- 新增测试覆盖原生通知 ID 写回、权限失败后重试、旧定时备忘录自动补建、过去/删除/已取消排除、触发 ID 回传、重复提醒推进到下一次，以及 AI 自动注册/删除取消提醒。
- 当前环境无 Android 真机与 JDK，Java 原生改动和 Android 13+ 权限弹窗、精确闹钟设置、真实通知触发需由 GitHub Runner 编译并在真机复验。

### 真机系统栏、触摸滚动与对话定位修复

- 修复 Capacitor 9 EdgeToEdge 真机顶部遮挡：主题增加 `--safe-top` / `--safe-right` / `--safe-left`，与底部安全区统一使用 `env(safe-area-inset-*)`；`.page`、备忘录、便签、闹钟、设置和 AI 助手页顶部均叠加安全区高度，状态栏和刘海区域不再盖住搜索条或标题。
- 修复真机备忘录列表无法上下滑动：`memo-card` 与便签 `note-row` 由 `touch-action: none` 改为 `pan-y`，卡片主体的竖向手势交还浏览器原生滚动。
- 保留排序能力：备忘录与便签新增可见拖拽手柄 `reorder-handle`，触摸屏长按手柄后才接管拖拽（手柄 `touch-action: none`），鼠标仍可长按卡片主体排序；普通在卡片上滑动不会启动排序或阻断滚动。
- 修复切回 AI 助手只看到第一条消息：历史消息改为直接滚动 `chat-stream` 容器到 `scrollHeight`，组件挂载和再次激活时等待布局完成后用 `auto` 定位到底部，新消息仍用平滑滚动到底部。
- 增加助手 `historyLoaded` 状态：同一个会话切页返回时保留当前消息，不在每次重新挂载时重复按“最新会话”覆盖；首次进入仍恢复最近会话，新建对话后切页也不会把旧会话重新加载回来。

### 真机问题修复验证

- `npm run typecheck` 通过；8 个测试文件、38 个用例全部通过；Vite 8.4.6 生产构建通过。
- 当前环境未连接 Android 真机，系统状态栏高度、触摸滚动手势和切页后的滚动位置需由用户真机复验。

### 单一备忘录助手与受控操作闭环

- 删除关键词路由、六大预设/自定义智能体的用户入口、独立提示词配置页、流式工具循环、工具确认卡片和旧提示词/工具执行模块；历史智能体、提示词版本和会话数据保留用于备份兼容，应用只初始化并暴露一个 `builtin-general`“备忘录助手”。
- 新增 `assistantProtocol.ts`：模型只输出一个受约束的 JSON 操作计划（`create` / `delete` / `query` / `chat` / `cancel_pending`），提取标题、正文、日期/时间表达、分类、重复表达和删除检索条件；禁止模型直接返回 Unix 时间戳。
- 普通对话和参数理解改为单次非流式请求；格式非法或为空时最多做一次无副作用重试，不再在一次用户消息内反复调用模型工具循环。只有普通闲聊/无法处理时才使用模型文本回复，且拦截“已添加/已删除”等未经 APP 执行的虚假成功宣称。
- 新增统一的“备忘录助手”配置组件：模型选择、唯一可编辑提示词、Temperature/Max Tokens/超时和只读最终提示词预览集中在同一页；设置中的“智能体配置”“提示词配置”两行合并为“备忘录助手”，统计页不再展示路由次数。
- 新分流规则：只有内容且没有时间的“记得买牛奶/记一下带伞”等请求直接写入便签；有日期与具体时间的内容经 `TimeParser` 换算后写入备忘录；明确说“提醒我”但缺少时间、日期模糊或时间已过去时保存待补充操作并追问，补齐后只写入一次。
- 参数仅含内容时由 APP 强制进入便签，即使模型误标了日程意图也不会创建无时间备忘录；原生提醒开关、重复提醒和取消提醒开关不被模型假装完成，重复提醒明确不写入，取消提醒不会误删事项。
- 删除按标题/正文/分类与日期时间解析出的真实候选执行：唯一精确匹配直接软删除到回收站并回读 `deleted_at`；多条候选持久化候选 UUID 并让用户选择序号；没有匹配如实回复。便签同样支持精确删除，并通过新增 `deleted_at` 改为软删除后回读校验。
- 数据库迁移 v9：为 `memo`、`quick_notes` 增加 `assistant_operation_id` 与唯一索引；为 `quick_notes` 增加 `deleted_at`；新增 `assistant_operations` 操作账本（会话、原话、动作、状态、参数、澄清、目标、结果、时间戳）。备份表清单同时补齐便签、统计事件和助手操作。
- 每次用户请求由 APP 生成操作 UUID，写入后按 `assistantOperationId` 回读备忘录/便签并核对字段；同一操作 UUID 重试返回已经存在的目标，不重复插入；相同有效标题与计划时间的备忘录、相同标题与内容的便签直接提示“没有重复添加”。
- 修复模型连接测试：改为单次非流式请求，不再把输出限制为 8 token；任何结构有效的 API 响应都视为连通，推理模型只返回推理占位而不返回可见文本时不再误报失败。
- 删除后的回复由 APP 根据真实数据库结果生成；待补充、多候选和模型回复异常都有明确状态，第二轮对话不会因为工具循环或模型最终回复失败而卡住或出现“数据已写入但界面报连接失败”。

### 单助手重构验证

- `npm run typecheck` 通过；Vitest 5 共 8 个测试文件、38 个用例全部通过；Vite 8.4.6 生产构建与 `cap sync android` 通过。
- 新增测试覆盖：无路由单助手、纯内容进便签、有时间才进备忘录、缺时间追问并在补充后只写一次、唯一删除、多候选选择删除、便签删除、同操作 UUID 幂等、相同内容去重、非法模型回复无写入/最多重试一次、虚假成功拦截、重复提醒不落库、取消提醒不误删、只读查询与新的非流式连接探测。

### 应用框架与云端工具链整体升级

- 运行时基线升级到 Node.js 24 LTS、npm 12.2.3，并在 `package.json` 声明 `engines`（Node >=24.15.0、npm >=12.0.0）与 `packageManager: npm@12.2.3`。
- 前端框架升级到 Vue Router 5.7.7、Pinia 4.1.1、Vite 8.4.6、`@vitejs/plugin-vue` 6.1.2、Vitest 5.1.2、sql.js 1.17.0；Vue 保持当前稳定版 3.5.48。
- TypeScript 从 5.9.3 升级到 6.0.3，并移除 TS6 已弃用的 `baseUrl`、显式声明 Node 类型与相对路径别名。当前 `vue-tsc@3.4.4` 实测无法加载 TypeScript 7.1.2 的 `./lib/tsc` 导出，因此不采用会导致类型检查直接崩溃的 TS7。
- Capacitor `core` / `android` / `cli` 同步升级到 9.2.1，`@capacitor/app` 9.0.3、`@capacitor-community/sqlite` 9.0.0；从官方 registry 重新生成 npm 12 可接受的 `package-lock.json`。
- Android 原生基线按 Capacitor 9 官方迁移指南升级：Gradle Wrapper 9.8.2、Android Gradle Plugin 9.4.1、Google Services 4.5.0，minSdk 26、compile/target SDK 37，Build Tools 37.0.0，并更新官方 AndroidX 版本与 Wrapper 二进制。
- 清除无 Cordova 插件工程中残留的 Cordova 模块引用；MainActivity 开启 EdgeToEdge 并补回 Capacitor 9 要求的 `density` configChanges；Release 按官方模板启用 R8 优化与压缩。
- GitHub Actions 全部升级到当前稳定版：`checkout@v7.0.1`、`setup-node@v7.2.0`、`setup-java@v6.3.0`、`setup-gradle@v6.5.0`、`upload-artifact@v7.0.2`；云端安装 Node 24、升级 npm 12.2.3、使用 Temurin JDK 25 和 Android SDK 37，消除 Node 20 / setup-java v4 弃用告警。

### 工具链升级验证

- 使用现有 Node 24.24.0 与临时 npm 12.2.3 执行全新的 `npm ci` 成功，共安装 199 个包。
- `npm run typecheck` 通过；Vitest 5 运行 7 个测试文件、28 个用例全部通过；Vite 8.4.6 生产构建成功；`npx cap sync android` 成功识别 sqlite 9.0.0 与 app 9.0.3 两个原生插件。
- 当前环境未安装 JDK/Android SDK，未在本地执行 Gradle Release 构建；Android 9 工具链的实际打包结果以 GitHub Actions 为准。

### AI 工具调用时间上下文修复

- `AgentRuntime` 现在把 `AgentRunInput.context.now` 传递给 `ToolExecutor`，结构化时间解析与分类评估优先使用调用方提供的时钟，不再回退到真实日期。
- 修复 `phase3.spec.ts` 中“明天下午三点”在跨过午夜后偏一天的问题；未提供 `now` 的生产调用继续使用 `Date.now()`。

### NaviX 风格视觉与细节优化

- 重构全局主题变量：统一浅色/深色背景、毛玻璃、阴影、输入框、次级按钮、分类胶囊和文字层级，并保留外观设置中的主题色、圆角、模糊、通透度与卡片高度控制。
- 删除确认弹窗改为更紧凑的圆角玻璃卡片，收敛标题与按钮尺寸，危险操作使用珊瑚红，补齐进入/退出动画和深色主题。
- 顶部搜索栏改为 44px 胶囊造型与线性搜索图标；备忘录新增按钮改为 NaviX 风格圆形玻璃按钮。
- AI 助手改为视口内弹性布局：消息、分类建议与执行确认在独立区域滚动，输入栏参与正常布局并随多行输入伸缩，消息末端锚点随滚动区更新。
- 重做对话气泡、AI 头像、空状态、路由标识、确认卡片、键盘/语音切换图标及输入控件样式。
- 底部导航固定为统一高度；`main.css` 集中定义导航和悬浮按钮安全区，备忘录、便签、闹钟、备忘录详情、编辑页和设置页共享同一套底部留白。
- 修正备忘录卡片置顶、删除、即将提醒等状态在深色模式下的对比度，并统一便签操作按钮与表单细节。

### 验证

- 对 27 个样式与 Vue 文件完成静态标签和括号配对检查；当前环境未安装 npm/Android 工具链，未在本地重跑 Vitest、类型检查或 APK 构建。
- 修复与样式调整已推送至 `main`，最终结果以 GitHub Actions 和用户真机验收为准。

## [未发布] - 2026-12-25

### 底部遮挡与便签编辑体验

- 备忘录、便签、闹钟页面加大底部安全留白，避免底部导航盖住最后一条卡片。
- 便签点击后直接进入编辑界面，不再弹出整张详情卡片和“修改”按钮；保存、归档、删除、取消直接平铺。
### 回收站与自动取消流程

- 备忘录删除改为软删除：新增 `deleted_at` 字段与索引，已删除内容进入回收站，可恢复。
- 首页统计新增红色“已删除”卡片，点击进入回收站视图；删除卡片可一键恢复。
- AI 删除语义简化：唯一匹配直接软删除并回复“已取消 xx:xx「标题」的备忘录”；多条匹配简单询问取消哪一条，用户确认后删除，不再要求复杂序号对话。
- 手动删除仍使用毛玻璃确认弹窗，提示删除后可在回收站恢复。
- 闹钟页原生插件补齐通知和麦克风权限检查方法。
### 多条匹配删除引导优化

- 多条匹配时，提示词要求明确列出候选序号，并引导用户回复“删除第几条”；用户未选择前不执行删除。
- 唯一匹配才直接调用删除工具并弹出 APP 确认卡片。
### 闹钟插件与 AI 场景规则修复

- NativeReminder 原生插件补齐 `hasNotificationPermission`、`requestNotificationPermission`、`hasMicrophonePermission`、`requestMicrophonePermission`，修复闹钟页“not implemented on android”。
- AI 通用规则系统化：新增/查询/修改/完成/重开/删除/取消提醒/时间解析/过期时间/空结果/高风险确认等场景均有明确约束。
- 取消已有事项时强制“先查询、唯一匹配后删除确认、多条询问、找不到如实告知”，并新增运行时拦截回归测试。
### 取消事项意图修复

- 系统规则和工具说明明确区分“取消已有事项”“取消提醒”“记录取消说明”：取消/不去了/删掉已有事项时必须先查询并用 delete_memo，禁止 create_memo 生成“取消……”新卡片。
- AgentRuntime 增加取消意图拦截：用户没有明确说“记录/新增/备忘”等创建词时，拒绝模型误调用 create_memo/update_memo/complete_memo，并反馈模型先 query_memos 再请求删除确认。
- “已完成/做完了”继续映射 complete_memo；“只取消提醒”映射 cancel_reminder，保留事项本身。
### AI 助手消息遮挡修复

- 增大 AI 助手页面底部安全留白，为悬浮输入栏和底部导航预留空间。
- 新增消息末端锚点与自动滚动，新消息和流式回复会滚动到最后一条位于输入框上方。
### 设置界面与提醒动效微调

- 缩小设置页标题、列表文字、返回圆形按钮、返回箭头、右侧箭头和头像预览，收紧卡片高度与间距。
- 设置列表恢复每项前置图标：用户头像栏显示当前头像，其余设置项显示对应功能图标并保留毛玻璃卡片。
- 备忘录即将提醒卡片的呼吸闪烁周期从 3.4 秒调整为约 2 秒一次完整循环。
### 新建备忘录语音气泡与滑动保存

- 新建备忘录页新增可拖动悬浮语音气泡：默认在右下角，按住或点击说话，拖动可移动并记住位置。
- 新增语音备忘录 AI 提取服务：识别文本交给默认模型，提取标题、正文、备注、分类、优先级、日期时间、重复规则和提醒开关，自动回填编辑表单；模型不可用时降级为标题/正文填充并提示。
- 新增滑动保存控件：拖动滑块到末尾保存；编辑页仍保留普通保存按钮。
- 新建页恢复原生提醒开关与重复规则设置。
- 语音保存后把识别文本和 AI 整理结果写入会话/消息，并在 AI 助手页面显示；AI 助手初始化时自动加载最近一次会话记录。
### 毛玻璃样式选项与自然语言提示词

- 删除确认弹窗改为参考图的灰色磨砂卡片：大圆角、居中标题与说明、灰色取消按钮、珊瑚红删除按钮，移除图标。
- 外观与布局新增卡片高度（紧凑/标准/舒适）、毛玻璃圆角（小/中/大）、模糊强度（轻/标准/强）、通透度（清透/标准/更实）以及恢复默认外观。
- 提示词编辑器隐藏模板变量与 include 片段：系统自动附加安全规则、分类、时间等运行时信息，界面只展示自然语言提示词。
- 新增“一句话补充要求”输入框，用户可用大白话追加修改后保存新版本；完整系统组合提示词折叠到高级查看中。
### 设置毛玻璃卡片与全局确认弹窗

- 设置主页按参考图重构：顶部左侧圆形毛玻璃返回按钮 + 标题，功能项改为带间距的圆角毛玻璃卡片。
- 头像设置保留当前头像大卡片、相册/默认按钮及下方备选头像，设置列表头像预览实时联动。
- 新增全局毛玻璃确认弹窗，替换删除备忘录、便签、模型、智能体时的系统 `window.confirm`。
- 确认弹窗支持危险操作样式，返回键可取消弹窗且不执行操作。
### 返回键策略与头像设置改版

- 接入 `@capacitor/app` 返回键监听：非备忘录页面返回时向备忘录主页收拢，备忘录详情返回主页，编辑页返回详情，仅备忘录根页退出应用。
- 设置子页按层级返回：提示词详情、弹窗、分类弹窗、模型/智能体表单、便签详情/编辑/归档视图先关闭当前层；返回键不触发保存。
- 头像设置改为参考图布局：当前头像大卡片、相册选择、使用默认头像按钮以及卡片下方备选头像。
- 默认头像改为灰底蓝色描边用户图标；设置主页“用户头像”行实时显示当前头像。
- 新增 `AvatarDisplay` 公共组件，统一顶栏与头像设置渲染。
### 便签详情、编辑与归档

- 便签卡片改为可点击，进入详情弹窗查看完整内容。
- 详情支持修改主题与内容、删除、归档，以及从归档中取消归档恢复。
- 便签页新增“归档”入口，在正常便签与已归档便签之间切换。
- 数据库迁移 v6 为 `quick_notes` 新增 `archived_at` 字段和归档索引。
### 原生插件注册修复

- MainActivity 中将自定义插件 `registerPlugin()` 移到 `super.onCreate()` 之前，修复 `NativeReminder plugin is not implemented on android` 等插件未注册错误。
- 同时覆盖 NativeReminder、SpeechRecognizer、DynamicIcon、SecureStorage 四个本地 Capacitor 插件。
### 提示词弹窗位置修正与主页图标

- 恢复“设置 → 提示词配置”的列表/详情方式。
- “设置 → 智能体配置 → 提示词”改为弹出卡片编辑，不再堆叠在列表最下面。
- 设置右上角主页按钮替换为深蓝底白色描边小房子图标。
### 备忘录统计筛选与置顶排序

- 首页统计改为今日待办（黄色）、即将提醒（浅红）、已过期（浅棕）、已完成（灰色），移除“全部待办”卡片；默认显示全部待办。
- 即将提醒窗口改为未来 2 小时内；新增已过期统计。
- 四个统计卡可点击切换筛选，再点一次回到全部待办；分类与搜索可与统计筛选叠加。
- 备忘录卡片新增置顶按钮；排序为置顶优先，置顶按最后点击时间倒序，其余按紧急/重要优先，再按添加顺序。
- 即将提醒卡片采用浅红背景与慢速呼吸闪烁动效，已过期卡片带浅棕提示。
- 数据库迁移 v5 为备忘录新增 `pinned_at` 字段与索引。
### 自动路由、统计与权限检查

- AI 助手移除显眼的智能体选择框；新会话第一条消息自动路由，路由后固定绑定当前会话，新对话重新自动路由。
- ChatService 自动记录智能体路由次数与实际模型请求次数。
- 数据库迁移 v4 新增 `usage_events` 表。
- 设置末尾新增“统计功能”：按 7/30/90 天或自定义日期统计新建/完成/未完成备忘录、便签、提醒、AI 对话与消息、模型请求次数、智能体路由次数。
- 设置末尾新增“权限检查”：检查通知、精确闹钟、后台电池优化与麦克风权限，缺失时引导到对应系统设置。
- 原生提醒插件新增麦克风权限检查与跳转应用设置能力。
### 模型预设、主页入口与提示词简化

- 模型配置新增 DeepSeek、通义千问、智谱 GLM、Kimi、豆包、硅基流动、MiniMax 等国内厂商预设，选择厂商和模型后自动填充 Base URL、API 类型、Temperature、Max Tokens、超时。
- 模型保存后可显示具体模型下拉框并“刷新模型”，通过厂商 `/models` 接口在线更新；在线失败自动回退预制模型列表，也支持自定义模型名/接入点 ID。
- 设置页右上角新增主页图标，可直接返回备忘录主页。
- 智能体配置隐藏工具权限等高级字段，只保留用户需要理解的模型与启用配置。
- 提示词配置改为点击智能体后弹出卡片编辑，不再把编辑区向下堆叠。
### 数据库修复与界面二次优化

- 修复 Android 原生 SQLite 初始化事务错误：改用插件 `beginTransaction/commitTransaction/rollbackTransaction`，事务内 `run(..., false)` 禁止自动包装。
- 四个主页面统一为“矮搜索条 + 右侧小头像”顶部栏；搜索分别过滤备忘录、对话、闹钟和便签。
- 设置页改为纯系统设置式纵向列表，去掉卡片与毛玻璃；配置项表单改为单列从上到下填写。
- 设置顺序调整为：头像选择、分类管理、外观与风格、APP 图标、WebDAV、数据备份、大模型、智能体、提示词。
- 新增 12 个系统头像与从相册上传头像，便签页右上角头像入口改为所有主页面统一显示。
- APP 图标扩展到默认、深蓝、海洋、薄荷、紫罗兰、落日六种原生 activity-alias。
- 提示词配置保留按智能体分别编辑、恢复预制提示词和预览最终提示词。
### 毛玻璃 UI 改版与便签功能

- 全局改为毛玻璃风格：柔和渐变背景、半透明卡片、模糊与圆角阴影，并适配深色主题。
- 底部导航图标重绘，第四入口由“设置”改为“便签”；设置通过便签页右上角头像进入。
- 备忘录首页移除标题与介绍，搜索框置顶，分类导航其次，四项统计卡片改为更矮的横向卡片；分类显示与顺序可在设置中调整。
- AI 助手改为微信式对话布局：默认语音输入，可切换键盘，发送位于最右侧，移除复制回复按钮。
- 闹钟页移除标题与介绍，仅保留横向提醒卡片和权限不足提示。
- 新增便签页：支持主题与内容新增、横向条状展示、删除；右上角默认头像可进入设置，并支持从相册更新头像。
- 设置页改为普通横向条目列表：头像、模型、智能体与模型、提示词、分类、外观与布局、备份、WebDAV、APP 图标。
- 新增提示词独立配置入口，保留每个智能体的默认提示词、修改与恢复能力。
- 数据库迁移 v3 新增 `quick_notes` 表与查询索引。
### 开发收尾与 P2 补齐

- 备份新增 PBKDF2 + AES-256-GCM 加密导出/解密恢复。
- 新增 Android 动态图标插件与第二套图标资源。
- WebDAV 新增基于导出时间的冲突比较策略。
- 提示词版本实现最近 50 个活跃版本归档策略，保护生效中和被引用版本。
- 文档状态调整为“开发完成，等待 GitHub 构建与用户手动验收”。
### 第六、七阶段与整体优化

- 新增原生提醒插件：通知、精确闹钟、权限自检、开机与时间/时区变化恢复接收器。
- 新增提醒服务：1:1 约束、调度、取消、状态同步；失败保留备忘录。
- 新增闹钟管理页和通知/精确闹钟/电池优化权限自检。
- 新增语音输入插件与助手页语音按钮，识别结果回填输入框。
- 新增 JSON 备份与恢复，含格式版本、数据库版本、导出时间和 SHA-256 校验。
- 新增 WebDAV 基础服务：配置、连接测试、上传、下载、列表与删除。
- 新增外观设置：浅色/深色/跟随系统、主题色、底部导航排序与隐藏。
- 新增首次启动三步引导。
- 完善备忘录编辑页的提醒开关与重复规则。
- 新增需求校验与追踪文档。

### 第六、七阶段验证

- `npm run typecheck` 通过；`npm test` 24 个用例通过；`npm run build` 与 Android 资产同步通过。
- 新增测试覆盖提醒调度/取消、备份导出/恢复与完整性校验。
- 原生插件与真机行为尚未验证；动态图标、加密备份、WebDAV 冲突策略仍待后续。
### 第五阶段：AI 自动分类确认与撤销机制

- 新增三路加权置信度融合：关键词分、模型分、规则分，权重与阈值从 `app_settings` 读取。
- 新增分类确认卡片：接受、修改、调整分类三按钮固定顺序，基于 `category_suggestions.expires_at` 的持久化倒计时。
- 高置信度创建 pending 建议；中低置信度保持未分类，不弹自动确认卡。
- AI 创建备忘录的工具调用会触发分类评估，并把建议卡片显示在 AI 助手页面。
- 新增操作日志与撤销：create/update/delete/complete/reopen 在窗口内原子回滚。
- 新增设置服务，提供分类权重、阈值、倒计时与撤销窗口默认值。

### 第五阶段验证

- `npm run typecheck` 通过；`npm test` 20 个用例通过；`npm run build` 与 Android 资产同步通过。
- 测试覆盖分类建议、过期自动接受、调整分类、中低置信度不入库，以及创建/更新/删除/完成撤销和撤销窗口过期。
### 第四阶段：AI 配置页、预设智能体与对话 UI

- 新增大模型管理：增删改、连接测试、默认模型、启停、API Key 安全存储。
- 新增智能体管理：6 个内置智能体自动初始化、自定义智能体新建/编辑/克隆/软删除、工具权限与参数跟随模型。
- 新增提示词管理：自定义保存新版本、恢复默认、历史版本列表、最终提示词预览和变量校验。
- 新增 AI 助手多轮对话：流式输出、停止生成、复制回复、路由状态条和高风险操作确认卡片。
- 新增会话与消息持久化：保存智能体、模型和提示词快照。
- 设置页按模型、智能体、分类三个页签组织。

### 第四阶段验证

- `npm run typecheck` 通过；`npm test` 17 个用例通过；`npm run build` 与 `npx cap sync android` 通过。
- 测试覆盖模型默认规则与密钥隔离、内置智能体初始化与兜底保护、自定义智能体克隆/软删除、提示词版本与变量拦截、会话与消息持久化。
- 流式接口、停止生成和确认卡片尚未在真实模型服务上联调。
### 第三阶段：内置 AI Agent 核心引擎

- 新增 OpenAI 兼容客户端：流式输出、非流式降级、JSON 容错修复、超时控制与 HTTPS Base URL 校验。
- 新增 11 个工具定义、ToolRegistry 权限白名单、ToolExecutor 执行器，高风险操作要求确认。
- 新增 AgentRuntime 多轮工具调用闭环与 AgentRouter 关键词路由，兜底全能助手受保护。
- 新增 TimeParser：结构化日期/时间转时间戳、时区保存、模糊与过期时间拦截。
- 新增 PromptManager：安全层、通用层、可编辑提示词、白名单动态变量、模板校验与 include 解析。
- 内置 6 个预设智能体提示词，并新增 Android Keystore AES/GCM 安全存储插件。
- `query_calendar` 按 Q-007-A 只查询 APP 内日程，不接入系统或第三方日历。

### 第三阶段验证

- `npm run typecheck` 通过；`npm test` 13 个用例通过；`npm run build` 与 `npx cap sync android` 通过。
- 测试覆盖关键词路由与兜底保护、工具调用创建备忘录、结构化时间转换、删除确认拦截、时间解析、提示词分层/变量校验、JSON 修复与 URL 校验。
- 安全存储原生 Java 插件尚未在真机验证；`query_calendar` 的精确日期窗口过滤留待对话 UI 阶段。
### 第二阶段：备忘录与分类基础业务

- 新增浏览器 SQLite WASM 驱动，执行同一套迁移并将数据持久化到 localStorage；Android 继续使用 Capacitor SQLite 原生驱动。
- 新增迁移 v2，使分类删除会清空历史分类建议的引用，同时保留提醒与备忘录。
- 扩展 MemoService：四项全局统计、按分类/未分类筛选、标题/正文/分类名实时搜索、分类联表信息、完成与重开及编辑校验。
- 新增 CategoryService：分类增删改、启停、顺序调整、名称去重、备忘录计数、删除时转为未分类或转移至其他分类。
- 完成备忘录首页、列表卡片、详情页、手动新增/编辑页与底部导航路由。
- 设置页新增分类管理：图标、颜色、描述、关键词、启停、上移/下移、删除方式选择弹窗。
- 分类选中状态持久化；删除当前选中分类或停用它时自动回到“全部”，无启用分类时隐藏分类导航。

### 第二阶段验证

- `npm run typecheck` 通过；`npm test` 7 个用例通过；`npm run build` 通过；`npx cap sync android` 成功。
- 测试覆盖 12 表迁移、提醒唯一约束、分类排序与转移、删除分类不级联提醒、全局统计不随筛选变化、中文/通配符搜索、编辑只更新显式字段，以及 SQLite WASM 重开持久化。
- 未在 Android 真机验收；本阶段不实现原生提醒、重复规则或提醒确认。
### 第一阶段工程

- 初始化 Vue 3 + TypeScript + Vite + Capacitor 工程，Capacitor core/android/cli 锁定 7.6.11，Vite 6.4.6 以匹配本机 Node 20.11。
- 生成 Android 原生工程，应用 ID 为 `top.wangshui898.aimemo`，compile/target SDK 35。
- 实现 SQLite 驱动抽象、Capacitor 原生驱动、开发用内存驱动，以及 12 张核心表的版本化迁移与索引。
- 实现基础 Repository、MemoService 写入通道，CategoryService 与 ReminderService 接口契约。
- 搭建 Pinia、Vue Router 四入口底部导航和备忘录、AI 助手、闹钟、设置四个占位页面。
- 新增 GitHub Actions：仅构建签名 Release；独立的 generate-keystore 工作流生成 JKS 和四个值供下载，用户手动填入仓库 Secrets。

### 验证

- `npm run typecheck` 通过；`npm test` 通过 3 个用例，覆盖 12 表迁移与提醒唯一约束；`npm run build` 通过。
- `npx cap add android` 与 `npx cap sync android` 成功。未在本地执行 Gradle 构建，因为当前环境缺少 JDK 与 Android SDK。
- GitHub Actions 工作流尚未在 Runner 上执行；签名 Release 需要先生成密钥或手动配置仓库签名信息。

### 文档基线

- 通读《AI 智能备忘录开发需求 v4.3》和原始七阶段进度表。
- 将需求源文件迁入 `docs/requirements/AI智能备忘录开发需求v4.3.md`，保留 V4.3 原文内容不变。
- 将规划源文件迁入 `docs/planning/DEVELOPMENT_PROGRESS.md`，保留原始任务与建议，并标注阶段路线待对齐。
- 新增根目录 `README.md`，提供产品基线、文档入口、当前里程碑与约束。
- 新增 `docs/AGENTS.md`、`docs/PROJECT_STATUS.md`、`docs/ARCHITECTURE.md`、`docs/OPEN_QUESTIONS.md`，区分已确认需求、推荐实现基线与待决事项。
- 建立需求 Word 评审稿生成脚本 `scripts/docs/build_docx.py`，其他工程文档保持 Markdown。
- 新增 `.gitignore`，隔离本地工具依赖、构建产物、签名材料与渲染校样。

### 交付物

- 新增 `docs/deliverables/AI智能备忘录产品需求与技术实施方案V4.3.docx`：原生 DOCX，含封面、可更新目录、页眉页脚，以及原生段落、列表和表格。
- 使用本机 Microsoft Word 刷新目录、字段和页码，导出 PDF 校样并逐页检查；最终为 18 页。校样修正了页脚对齐、元数据重复、代码块跨页、文字界面图、清单双项目符号、数据库字段断词与末尾空白页问题。
- 按用户澄清移除额外生成的规划 Word 副本；仅需求主文档保留 Word 评审稿，其余文档保持 Markdown。

### 验证

- `python -m py_compile scripts/docs/build_docx.py` 通过。
- 最终 DOCX 经 Microsoft Word 打开、更新目录/字段并导出 18 页 PDF，再以 120 DPI 逐页查看 PDF 渲染；封面无页眉页脚，正文页码、目录项、表格表头与分页正常。
- 未运行应用代码、数据库迁移或 Android 构建；仓库尚无应用实现。

### 待确认

- 记录 Q-001 至 Q-007，详见 `docs/OPEN_QUESTIONS.md`。Q-001 阶段路线与 Q-002 第一阶段数据基线阻塞开发；其余在进入相应能力前确认。
