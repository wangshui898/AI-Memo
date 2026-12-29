# AI-Memo 开发文档

> 用途：从空目录重建、继续迭代、云端发布和验收 AI-Memo。
> 基线：数据库 schema v15；前端依赖见 `package.json`；Android minSdk 26；本轮自动验证为 35 个测试文件、187 个用例。`[x]` 表示代码、文档与自动验证已完成，不表示真机厂商策略已验收。

## 1. 文档关系与协作约定

- [需求文档](../requirements/AI智能备忘录产品与开发基线v5.0.md)回答“做什么、为什么、何时算完成”；[详细设计文档](../ARCHITECTURE.md)回答“如何组织代码、数据和交互”；本文回答“如何从零做、如何验证和发布”。
- `README.md` 面向使用者，只介绍功能与安装使用，不属于内部三份重建文档。需求、详细设计、开发文档必须随每次结构、行为、配置或发布机制变化一起更新。
- 提交标题使用简体中文并直接概括结果；正文用 `1. 2. 3.` 写面向用户的完整更新内容，发布脚本会按顺序整理为 Release notes 和 APP 更新卡。
- 重大更新在提交正文最后单独一行写 `重大更新: true`。普通提交不写；APP 默认手动检查，只有清单 `majorUpdate=true` 才在启动/回前台自动弹窗。工作流也兼容 `Major-Update: true`、`重大更新: 是`、标题 `[重大更新]` 与手动 dispatch 参数。
- 用户电脑不安装 Android SDK、JDK 或模拟器。前端类型检查/单测可在已有 Node 工具下运行；Java/Gradle 编译、APK 签名、Release 由 GitHub Actions 完成。不得把本地静态检查写成真机验证。

## 2. 技术基线与目录

| 项 | 固定值 |
| --- | --- |
| 应用 ID / 名称 | `top.wangshui898.aimemo` / AI备忘录 |
| 前端 | Vue 3.5.48、Vue Router 5.7.7、Pinia 4.1.1、TypeScript 6.0.3、Vite 8.4.6 |
| 移动端 | Capacitor Core/Android/CLI 9.x、Capacitor App 9.x、@capacitor-community/sqlite 9.0.0 |
| 数据 | SQLite v1–v15；Android CapacitorDriver，Web/测试 SQL.js；业务时间统一 UTC 毫秒 |
| 测试 | Vitest 5.1.2、vue-tsc 3.4.4，SQL.js 真迁移库 + fake bridge/transport |
| 云端 Android | Node.js 24、npm 12.2.3、Temurin JDK 25、Gradle 9.8.2、AGP 9.4.1、compile/target SDK 37、build-tools 37.0.0、minSdk 26 |
| 发布 | GitHub Actions 构建签名 APK、版本化 Artifact、`v<versionName>` Release、`update.json` |

重建时按以下目录形成依赖清晰的结构：

```text
src/
  ai/              JSON 协议、时间解析、OpenAI 兼容请求
  assets/          APP 图标、27 个模型品牌 SVG
  components/      卡片、顶栏、选择器、设置面板、通用反馈
  composables/     键盘、长按拖动等跨页交互
  constants/       图标、头像、模型模板常量
  database/        Driver、迁移、Repository、管理入口
  native/          Capacitor 插件 TypeScript bridge
  router/          路由与主导航
  security/        SecureStorage 封装
  services/        ServiceRegistry 与全部业务服务
  stores/          Pinia 页面/全局运行状态
  styles/          全局设计变量与玻璃视觉
  types/           数据模型、助手卡片
  utils/           时间、排序、重复、撤销、返回、剪贴板
  views/           9 个页面路由组件
android/app/src/main/java/top/wangshui898/aimemo/
  MainActivity.java 与 9 个 Capacitor 插件
  ReminderReceiver / Rescheduler / RingService / AlarmActivity / GuardService
prompts/           内置与远程个性提示词
scripts/           appVersion / releaseNotes / releaseMetadata
tests/             业务、纯函数、页面结构契约、脚本回归
docs/              只保留本文件、详细设计、需求文档
```

## 3. 空项目初始化

### 3.1 创建工程

1. 安装仓库锁定的 Node/npm（当前 CI Node 24、npm 12.2.3），以 Vue 3 + TypeScript + Vite 模板初始化，开启 `strict`、`noUnused*`、`noUncheckedIndexedAccess`，配置 `@ → src` 与 Vite ES2022 输出到 `dist`。
2. 安装表中精确依赖并提交 `package-lock.json`；不要自行跨 Capacitor 主版本混装。将 `package.json` 的 `engines` 固定为 Node ≥24.15、npm ≥12，防止 CI 与本机漂移。
3. 配置 `capacitor.config.ts`：appId、appName、webDir=`dist`、androidScheme=`https`。添加 Android 平台后按本文 Manifest 基线声明权限/Receiver/Service/FileProvider/图标别名；不要把 `android/` 放入忽略文件。
4. 配好字体/玻璃设计变量、Vue Router 的 9 条路由与 Pinia。先写纯函数与迁移测试，再叠 UI，避免用页面行为掩盖数据错误。
5. 安装脚本：`npm run typecheck`、`npm test`、`npm run build`、`npm run cap:sync`。本项目日常只需前三者；云端在 Web 构建后执行 Capacitor sync 与 Gradle。

### 3.2 建议提交顺序

| 顺序 | 可独立验收的增量 | 必须同时存在的测试/文档 |
| --- | --- | --- |
| 1 | Driver、v1–v15 迁移、SQLite 管理、ServiceRegistry | 迁移幂等、外键、UTC、数据隔离 |
| 2 | 分类、备忘录、便签、统计、操作日志 | CRUD/软删除/恢复/完成/排序/统计 scope |
| 3 | 玻璃主界面、卡片手势、选择器、详情内联编辑、字号系统 | 菜单首击、外部取消、排序、键盘贴底、响应式 |
| 4 | 模型/安全存储、单智能体、TimeParser、操作账本、结果卡/撤销 | 协议拒绝、幂等回读、候选、提前/延后/重复、5 秒窗口 |
| 5 | 云语音、远程提示词、离线兜底 | 文字先落库、无 Key 门控、缓存优先级、硬协议不可覆盖 |
| 6 | 原生提醒、守护、权限、闹钟页/卡片喇叭与频率 | 精确/降级、commit、取消优先、权威同步、错过/重复 |
| 7 | 配置/数据备份、加密、MediaStore、WebDAV、自动备份、初始化 | scope 隔离、SHA/AES、失败归因、5 秒确认 |
| 8 | 更新清单/APK 校验、全局更新状态、关于页、Actions Release | 并发源、SHA、持久化、重大更新/7 天忽略、关闭旧任务 |

## 4. 核心实现清单

### 4.1 数据与业务服务

- `migrations.ts` 只追加迁移，v15 后禁止修改已发布语句。核心表 16 张，数据备份与数据初始化共用 `DATA_TABLES` 11 表。所有 ID 用 UUID/稳定唯一 ID，时间为整数毫秒，外键开启并验证级联。（字段见详细设计第 2 节。）
- `createServices(driver,{trackBackupChanges})` 是唯一业务入口。正式环境包 `BackupChangeDriver` 标记 config/data 改动并通知自动备份；初始化服务使用原始 driver，防止破坏性操作触发备份。
- Memo/QuickNote 写操作返回回读对象；删除是软删除，永久删除必须已在回收站。完成、删除、恢复都按需求改变提醒状态。分类删除只迁移或置空引用。
- `DefaultReminderService` 实现 schedule/cancel/list/listCards/setRingCount/setRepeatRule/reconcile/reconfigure/syncTriggered/triggeredHistory/synchronizeNativeSchedules/permissionState。任何列表展示的提醒状态来自 SQLite，次数/频率额外回读 reminder。

### 4.2 智能体

- 只创建内置 `builtin-general`“备忘录智能体”。系统提示由“不可覆盖的只读 JSON 协议 → 个性提示词 → 运行时 now/时区/分类/pending/现有事项”组成，顺序不可交换。
- 模型只理解自然语言并返回参数：action、标题/正文/分类名/优先级、date_expr/time_expr、repeat_rule、scheduleRequested、提醒偏移、revert_previous、target/candidate/reply 等。拒绝模型直接给时间戳或 SQL。APP 做确定性换算、追问、业务写入、提醒注册、operation UUID 回读和结果卡。
- `assistant_operations` 持久化 planned/awaiting_input/succeeded/failed/cancelled、累计 payload、updateArgs、候选/已选目标。创建同标题同时间或同标题正文去重；修改先保留 before/updatePatch 供撤回；删除唯一目标才执行，多条让用户选。任何回复前回读实际业务行，模型口头声明不算成功。
- 修改立即生效，撤回只恢复本次 patch 与提醒快照；消息 metadata v15 记录结果卡和撤回时间，撤回按钮按 `occurredAt+5000ms` 展示，重开历史不复活。旧 confirmed 只读兼容。手动新增页“识别自然语言”只回填表单，用户明确保存后才写库，并记录一张与 AI 创建相同的结果卡。

### 4.3 原生提醒与后台

- 必读实现顺序：`reminderBridge.ts` 定义方法 → `NativeReminderPlugin.java` 同步写 SharedPreferences 并调用 AlarmManager → `ReminderReceiver` 到点校验/通知/响铃/续次/推进 → `ReminderRescheduler` 开机重排 → `ReminderGuardService` 条件守护 → JS 启动/回前台 `synchronizeNativeSchedules`。
- SQLite 活动且 scheduled 的集合是权威。每次启动先吸收真实 triggered，再归一非活动残留、prune 原生多余项、补缺失未来任务、处理已过期的一次性/重复项。原生层不可精确时降级 `setAndAllowWhileIdle`；测试要保留精确与非精确两条静态契约，但真机行为由外部验收。
- Manifest 必须同时声明 boot/time/zone/date/package-replaced Receiver、普通与条件守护 FGS、全屏 Activity、FileProvider，以及详细设计第 5 节列出的权限。守护只展示静音低优先级常驻通知；无任务立即停止。
- 权限页与闹钟页必须解释通知、精确闹钟、全屏、电池、自启动、守护。厂商自启动页没有可靠读取 API，只能跳转并让用户确认，禁止显示虚假的绿色已授权。

### 4.4 备份、语音、更新

- 配置/数据分别导出、校验和恢复；密钥不进普通备份。配置白名单、canonical JSON SHA-256、PBKDF2/AES-GCM 与错误恢复按详细设计第 7 节实现。数据恢复后取消旧任务并全量重建未来提醒；配置初始化清 Key/提示词/设置保业务，数据初始化先成功取消提醒再清 11 表。
- 语音采用 AudioRecord 内存 PCM→WAV，云端 multipart 转写，文字先作为 user message 落库后再交给唯一智能体；音频不写文件。未配置 speech 模型时 UI 不展示可用态，点击才解释不可用。系统 SpeechRecognizer 遗留代码保留兼容，不得接入主链路。
- 更新先并发取加速器与官方 `update.json`，验证清单后才决定 available；用户点击下载后才出现进度。OkHttp 全异步 enqueue，不阻塞 Capacitor 桥/SQLite。APK 流式写 `.part`、计算 SHA/长度，校验包名/更高 versionCode，FileProvider 调起安装器后关闭旧任务。普通更新不自动弹，重大更新启动/回前台检查并支持关闭本次或 7 天忽略。

## 5. 构建、版本与 GitHub Release

`scripts/appVersion.mjs` 从 Actions 的 run/attempt 计算：

- `versionName = 主.次.<run>[.<attempt>]`，当前主版本 1、次版本 0；同提交重跑得到新构建号。
- `versionCode = run * 1000 + attempt`。写入 Gradle 并在构建前导出 `APP_VERSION_NAME` 等环境变量；不得手工覆盖成固定值。

`scripts/releaseNotes.mjs` 读取上一 `v*` tag 到 HEAD 的非合并提交完整正文，优先提取编号/短横线条目并连续重排；某提交无条目时用标题，全部为空才兜底。`scripts/releaseMetadata.mjs`  rename/计算 APK 的 SHA-256 与字节数，生成 Release notes 与清单：

```json
{
  "versionCode": 52011,
  "versionName": "1.0.52011",
  "apkFile": "AI-Memo_v1.0.52011.apk",
  "sha256": "小写64位摘要",
  "size": 12345678,
  "publishedAt": "ISO-8601",
  "notes": ["1. ...", "2. ..."],
  "majorUpdate": true
}
```

`.github/workflows/android-build.yml` 在 main push 或手动 dispatch 执行：checkout 完整 tags/history → Node 24 → npm 12.2.3 → appVersion → JDK 25 → Gradle cache → 安装 SDK platform/build-tools 37 → npm ci → typecheck/test/build → cap sync → 解码签名 → `gradlew assembleRelease` → 版本化 APK/说明/清单 → `gh release create --latest` → 上传版本化 Artifact。SDK 包名必须是 `platforms;android-37.0`、`build-tools;37.0.0`，不要写成仓库不存在的 `platforms;android-37`。

首次在 GitHub 配置必须由 `generate-keystore.yml` 生成并妥善保管四个 Repository Secrets：`KEYSTORE_BASE64`、`KEYSTORE_PASSWORD`、`KEY_ALIAS`、`KEY_PASSWORD`。同一包名升级必须始终使用同一签名；Secret 丢失会阻止覆盖升级。Runner 的 workflow 日志只用于报告结果，不在私有仓库方案中伪造状态提交。

## 6. 当前开发状态

### 6.1 已完成模块

- [x] 工程/数据：Vue3/TS/Vite/Pinia/Router/Capacitor/SQLite、v1–v15、三驱动、ServiceRegistry、备份改动追踪、Node/npm/JDK/SDK/Gradle 升级与签名 CI。
- [x] 备忘录：CRUD/搜索/分类/优先级/计划/提前延后/频率/置顶/拖拽/完成/重启/恢复/清理、六统计及分类联动、正文仅详情、分类下拉、删除右上、淡蓝双时间卡、扁平浅绿频率胶囊、关闭灰显/周期顺延恢复、过期 Portal 轻提示、静默刷新。
- [x] 详情：仅新增表单；旧编辑路由重定向；分类→30px喇叭→状态不溢出；标题浅底自适应、标题/正文白底蓝框内联且仅明确保存落库；计划/提醒等宽卡、15 分钟箭头、跨提前/延后、滚轮无标签、真实几何中心定位、严格分钟档高亮、圆润共享返回。
- [x] 便签：分类/搜索/置顶/复制/完成/删除/恢复/批量、分层只读/内联详情、历史预览、右上删除、底栏一排、拖动；记录浮层与批量只影响可见集合。
- [x] 分类/外观：72 预设 Emoji、自定义收藏和角标、删除迁移；浅深/系统主题、头像、三 APP 图标默认思维清单、四折叠、五类 85–125% 字号、所有文字控件自适应、统一按压和零系统高亮。
- [x] 智能体：单备忘录智能体、固定 JSON、中文时间/日常习惯/提前延后/相对时长/重复、多轮 pending、候选、幂等去重回读、修改立即生效与 5 秒撤回、结果卡、远程个性提示与硬规则兜底。
- [x] 模型/语音：chat/speech 分途、27 品牌 SVG、无静态模型回退、实时刷新与测试、紧凑模型卡/自绘下拉、内存 WAV 云转写、文字先入库、AI 单行输入/云语音门控/键盘贴底。
- [x] 提醒：精确/非精确降级、同步落盘、一次三次与声音振动、小时/日/周/月、月末锚点、关闭优先、迟到广播拒绝、活动 SQLite 权威同步、缺失补回、离线一次性失效不补响、重复推进未来、条件守护、开机/改时/时区/升级重排、权限与厂商自启动入口。
- [x] 备份/初始化：配置/数据隔离、SHA/AES、本地目录与 WebDAV、手动/定时/自动、失败归因、3 秒成功提示、5 秒双确认初始化。
- [x] 发布/更新：中文编号说明、版本递增、Release/Artifact/update.json、加速器/官方竞速、异步下载/进度/取消/SHA、安装器关闭旧任务、全局持久化、普通手动/重大自动/7 天忽略。
- [x] 全局交互：历史/下拉/菜单首击防穿透、系统返回逐级与根页双击、输入法隐藏底栏并贴底、SettingInfo、统计/设置顺序与说明压缩。

### 6.2 本轮自动验证

实际执行结果（以提交前命令输出为准）：

- `npm run typecheck`：通过。
- `npm test`：35 个测试文件、187 个用例全部通过。
- `npm run build`：通过。
- 本轮新增/强化覆盖：Native pending 同步 commit、精确权限缺失降级、prune 返回 present、自启动与守护 Manifest、SQLite 活动权威清单、关闭/完成任务残留清除、未来任务补注册、离线一次性不补响、周期只推进未来、迟到回传忽略、冷启动与回前台调用同步入口。

自动测试使用 fake/静态契约，不能证明 Java 在 Android 37 的真实编译、OEM 是否放行 FGS、AlarmManager 是否准点、锁屏全屏是否展示或云端账号可用。

## 7. 外部验收与发布检查

每次推送 main 后按以下顺序验收：

1. Actions 必须完成 typecheck、187 测试、Vite、Capacitor sync、JDK/Gradle、SDK 37 安装、签名 assembleRelease；确认 Release 与 Artifact 中 APK 都是 `AI-Memo_v<versionName>.apk`。
2. 真机覆盖：设置 1 分钟后提醒并锁屏；退到后台；从最近任务划掉；杀进程/系统回收；收到一次/三次；重启设备；修改系统时间/时区；覆盖安装升级。确认到点响铃和通知/全屏状态一致。
3. 反向覆盖：A 提醒后手动关喇叭，等过点再冷启动，不得补响、复活、写入已提醒；完成或删除同样；原生层人工残留由权威同步清除；无权限机型的降级路径可注册但明确提示可能延迟。
4. 在厂商系统里逐项打开通知、精确/全屏、电池放行、自启动并确认守护通知存在；专门核对小米/华为/荣耀/OPPO/vivo/三星页面跳转。用户“强行停止”后不把不响误判为普通 bug，系统允许手动重新打开后应同步恢复未来任务。
5. 真实模型核对创建/修改/删除/候选/追问/重复/提前延后/5 秒撤回；真实语音核对临时 WAV、转写、用户消息先落库；真实 WebDAV 核对目录/上传/列表/恢复；真机核对更新未知来源授权、下载 SHA、安装关闭旧任务和升级后清除旧提示。
6. 用重大更新提交触发一次完整发布，旧版本启动或回前台应自动弹“重要更新”；关闭本次与 7 天忽略分别验证。验收完成后再写普通提交，确认旧客户端不再被自动弹窗。

## 8. 开发记录与关键决策

旧变更日志已合并到本开发文档，后续只维护这里，不再新增独立 CHANGELOG。

### 阶段一：工程与数据地基

Vue/Capacitor/SQLite 工程从零建立，修过浏览器与 Android 驱动差异、查询类型、迁移幂等和外键。引入 ServiceRegistry 后页面不再直写数据。框架与云端工具链随后升级到 Node 24/npm 12/JDK 25/SDK 37/Gradle/AGP 当前值，解决旧 Node/action 弃用和错误的 `platforms;android-37` 包名。应用版本改为由 Actions run/attempt 自动递增。

### 阶段二：本地业务与交互成型

先完成分类、备忘录、统计、回收站、批量清理，再制作便签、完成归档、恢复和详情。多轮用户反馈逐步定了最终布局：正文只进详情、删除右上、分类放底栏前端、计划和提醒拆双时间、频率动态展示、已完成/过期/删除有独立记录与清理入口。拖动从容易误触的 4 点改为主体 600ms/手柄 180ms，确认前 8px 可滚动、确认后 4px 跟手并实时让位；删除 2 秒复制和左滑，改回显式复制文字。

### 阶段三：AI 从多智能体收敛到受控单智能体

早期 AgentRouter、Tool Calling、多提示词和分类置信度原型效果不稳定，最终删除运行时路由，只保留“备忘录智能体”。根因是模型不可信地直接宣称成功或生成时间；重构为“模型只提取参数，APP 确定换算/执行/回读”。增加 operation UUID、pending 累积、候选、幂等去重、updatePatch 和真实回读，解决“说已记但没记/取消无下文/重复一堆”。中文时间扩展了早晚语境、相对分钟、提前/延后、重复与月末锚点；备注通道彻底移除。修改默认生效，不再要求无意义确认，误改只提供 5 秒“撤回本次修改”。

### 阶段四：模型、语音与提示词

模型配置拆 chat/speech，密钥进入 Android 安全存储。模型列表全部在线刷新，避免预置模型已弃用却仍可选；模型卡从大段表单压缩成品牌、下拉、刷新和一排操作。系统语音识别被云端转写替代，AudioRecord 内存生成 WAV，转写文字先留历史再进智能体，因此删除临时音频仍可核对原话。远程提示词只作为个性补丁，冷启动静默拉取并记录状态，失败回退最近缓存/本地/内置；硬协议始终由代码控制。日常口语、日期习惯、重复、偏移与输出约束都固化到内置提示词和确定性兜底，不能依赖远程文件才能正确工作。

### 阶段五：提醒可靠性加固

提醒经历过 JS 定时、通知权限阻挡、精确权限硬拒绝、异步落盘和旧状态回魂等故障。最终链路是以 Android AlarmManager 与真实广播为触发源，前台 RingService 负责声音/震动/全屏，SQLite 管业务意图，原生 SharedPreferences 管待执行元数据。关闭优先、后台迟到丢弃和历史去重解决了已关闭任务再次响。最后一轮又补上非精确降级、同步 commit、活动权威清单、缺失恢复、错过一次性失效、周期推进、条件 FGS 守护和自启动入口。明确记录 Android 平台边界，不再承诺绕过“强行停止”。

### 阶段六：备份与初始化

旧 WebDAV 实现改原生 OkHttp，备份拆配置与数据，引入 SHA-256、PBKDF2/AES-GCM、MediaStore 目录、WebDAV 列表选择恢复、手动/定时/自动与目标复选。失败提示落实为哪个 scope/模式/local/WebDAV/原因，成功 3 秒收起。初始化放备份中心并增加原生闹钟取消保护和 5 秒等待确认，所有静态说明收进 SettingInfo。

### 阶段七：视觉、手势与系统适配

样式由早期原生控件感改为 NaviX 启发的玻璃与渐变体系。真机去掉系统方形点击高亮，统一按压缩放；历史、模型菜单改不透明渐变和首击关闭；便签/闹钟/AI 输入与键盘做了贴底；状态栏预留原生顶部安全区，返回图标统一为圆头。详情调过多轮字重、方向与颜色，最终主题/内容均为浅色纸面、白底蓝框内联、外部/返回/Esc 取消。字体改五类变量并清理 65 处固定高度。时间滚轮先后修过快捷档不高亮、乱滚后不定位、固定 34px 假设导致真机两格偏移，最终用真实矩形中心与 260ms 定位保护。所有相关阶段都有结构或纯函数回归；真实触感和厂商 WebView 仍由真机验收。

### 阶段八：发布与客户端更新

Actions 从仅上传 APK 演进为 main push 自动创建 latest Release。发布说明不再堆提交目录，而由提交正文编号条目整理；APK 文件名、Artifact 内名、清单 apkFile 与版本一致。APP 端增加检查更新状态持久化、全局更新卡、加速器/官方并发、严格清单与 APK 双重校验、异步下载、进度、取消和安装。最终区分普通/重大更新：普通不打扰，重大更新启动自动弹，可关闭本次或七天静默；安装器启动后关闭旧任务，新版本启动清旧提示。本轮以 `重大更新: true` 作为真实客户端自动更新验收样本。

## 9. 后续修改守则

1. 新行为先写进需求文档的业务规则/验收，再在详细设计补状态流、表和接口，最后按稳定 ID 实现迁移和测试。
2. 不修改已发布迁移；不把密钥写入 SQLite、偏好、备份、日志、Release notes 或测试夹具；不增加第二业务智能体或让模型直接执行 SQL。
3. 任何提醒改动同时检查 JS Service、桥契约、Java Receiver/Rescheduler/Guard、Manifest、SQLite 状态和真机验收清单。仅改 JS 定时器、只改通知或仅用单测都不能视为完成。
4. 任何 UI 改动同时检查 85–125% 五类字号、浅深主题、窄屏、输入法、系统返回、首击遮罩和长内容溢出。纯视觉断言不能替代真实设备触摸与可读性检查。
5. 提交前运行 typecheck、全量 test、production build、`git diff --check`；只推送有意的源码/文档/清单，确认 README 未被无意修改。推送后等用户反馈 Runner 结果，持续修复直到 Actions 和真机通过。
