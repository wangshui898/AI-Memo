# AI-Memo 开发协作规范

开始工作前先读 [V5.0 产品与开发基线](requirements/AI智能备忘录产品与开发基线v5.0.md)、[架构](ARCHITECTURE.md)、[当前状态](PROJECT_STATUS.md)。V4.3 及历史 DOCX 只用于追溯，不再指导开发。

## 权威顺序

1. 用户当前最新明确指示。
2. V5.0 产品与开发基线。
3. ARCHITECTURE 中的不变量与接口边界。
4. PROJECT_STATUS / REQUIREMENT_TRACEABILITY 的验证状态。

## 技术红线

- 技术栈：Vue 3、TypeScript、Vite、Pinia、Capacitor、SQLite；不更换跨端框架或数据层。
- SQLite 是唯一结构化业务存储；UI/AI 不直接访问数据库，写入经 Service。
- 结构修改必须增迁移；当前最新 v15，不运行时改表。
- 唯有 `builtin-general`“备忘录智能体”。不得恢复多智能体路由、自由 Tool Calling 循环或独立提示词管理设置。
- 模型只返回固定 JSON 意图参数；不返回最终时间戳，不执行 SQL，不自行宣布成功。APP 负责 TimeParser、schema、业务校验、追问、候选、UUID、回读与回滚。
- AI 写操作必须写 `assistant_operations`、关联业务 operation ID、写入后回读、失败可解释；重复请求幂等。
- 提醒必须由 Android 原生 AlarmManager/通知/前台铃声服务完成；每天/每周/每月周期由原生 Receiver 推进，重启、时区与改时由原生广播恢复。注册失败保留备忘录并明确提示。
- API Key、WebDAV 密码只进入 SecureStorage；不进仓库、日志、普通备份或 Pinia 持久化。
- 更新只接受 HTTPS；APK 必须校验大小/SHA/包名/更高 versionCode，最终由系统安装器校验签名，不尝试绕过系统确认。OkHttp 更新网络必须异步执行，不得阻塞共享 Capacitor 原生桥。
- 历史和现有交互中的产品边界以 V5.0 为准，例如：单一智能体、云端语音输入服务、便签独立详情、分类/优先级可在卡片底栏修改、更新由 GitHub Release 驱动。

## 文档维护

- `docs/requirements/…v5.0.md`：当前产品/重建基线；功能或行为变更先更新此基线。
- `docs/ARCHITECTURE.md`：当前技术结构、数据模型、服务/原生桥和不变量。
- `docs/PROJECT_STATUS.md`：当前完成范围、自动化验证、外部验收待办。
- `docs/REQUIREMENT_TRACEABILITY.md`：当前需求编号到实现/验证映射。
- `docs/planning/DEVELOPMENT_PROGRESS.md`：阶段任务与当前验收边界。
- `docs/CHANGELOG.md`：历史记录，只追加，不改写旧版本经历。
- `docs/OPEN_QUESTIONS.md`：产品决策和当前限制；已解决项保留结论。
- `README.md`：面向使用者的安装、使用、更新和开发说明。

每次代码、交互、构建、数据库或产品边界变化都必须同步对应文档，不等待用户提醒。未由当前环境执行的 Android/真机/真实账号验证必须标为外部待验收。

## 验证规则

- 本地可用检查：`npm run typecheck`、`npm test`、`npm run build`、`npx cap sync android`。
- 本仓库工作环境可不安装 JDK/Android SDK；Java/Gradle 改动由 GitHub Actions 编译，不能声称已本地原生验收。
- 自动化基线必须写实际文件/用例数，禁止把历史数字当当前基线。
- 真机能力、真实模型、云语音、WebDAV、Release 发布与安装升级必须明确标为外部验收。

## 密钥与发布

- Release 签名使用 `KEYSTORE_BASE64/KEYSTORE_PASSWORD/KEY_ALIAS/KEY_PASSWORD` Secrets。
- `main` push 自动发布正式 Release、`update.json` 和版本化 Artifact；手动 workflow_dispatch 可填更新说明或关闭发布。
- 每次提交标题使用简体中文概括本次更新，并在提交正文用 `1. 2. 3.` 整理面向用户的更新内容；`releaseNotes.mjs` 会把这些编号条目重排进 Release notes、`update.json.notes` 和 APP 更新卡。缺少正文编号时才退回提交标题编号，不能只写英文 Conventional Commit 或无意义占位文案。
- 普通版本默认手动更新；只有用户明确指定为重大更新时，才在提交正文加入 `重大更新: true`（或使用 `[重大更新]` 标题/手动 `major_update`）。该参数写入 `update.json.majorUpdate` 并触发 APP 启动/回前台自动弹窗；不要默认开启。
- 不可提交 keystore、密码、API Key、WebDAV 密码。

## 完成定义

需求/行为已实现并映射到代码；自动化检查通过；文档同步；未验证原生/外部项明确登记；工作区无密钥和临时产物。
