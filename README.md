# AI 备忘录（AI-Memo）

本地优先的 Android AI 备忘录应用：用自然语言新增、删除或查询备忘录与便签；有时间的内容进入备忘录，只有内容没有时间的事项进入便签。模型只负责理解参数，应用负责校验、执行与确认结果。

> 当前状态（2026-12-26）：功能开发、NaviX 风格视觉优化、框架/工具链升级以及单助手受控操作闭环已完成，并补充真机顶部安全区、触摸滚动、对话定位与闹钟权限/注册/提醒列表整链路修复；等待本次提交推送后的 GitHub Actions 结果、APK 产出和用户真机复验。详见 [项目状态](docs/PROJECT_STATUS.md) 和 [需求校验](docs/REQUIREMENT_TRACEABILITY.md)。

## 产品基线

| 项目 | 基线 |
| --- | --- |
| 产品名称 | AI备忘录 |
| Android 包名 | top.wangshui898.aimemo |
| 需求版本 | V4.3（预设智能体与提示词优化版） |
| 产品形态 | Android 优先，无注册登录，不依赖外部 Dify / Agent 后端 |
| 技术路线 | Vue 3 + TypeScript + Vite + Capacitor + SQLite |
| 构建路线 | GitHub + GitHub Actions，Node.js 24 / npm 12.2.3 / JDK 25 / Android SDK 37 |

## 文档入口

| 文档 | 用途 |
| --- | --- |
| [产品需求 Word 版](docs/deliverables/AI智能备忘录产品需求与技术实施方案V4.3.docx) | 适合评审、打印和批注的 18 页排版稿，目录与页码已刷新 |
| [产品需求 Markdown 源](docs/requirements/AI智能备忘录开发需求v4.3.md) | 需求的权威源文件；修改需求先改这里，再重新生成 Word 稿 |
| [开发进度](docs/planning/DEVELOPMENT_PROGRESS.md) | 各阶段实现状态、后续体验迭代与外部验收边界 |
| [项目状态](docs/PROJECT_STATUS.md) | 已完成、进行中、未开始和当前阻塞 |
| [架构基线](docs/ARCHITECTURE.md) | 技术边界、逻辑分层、数据不变量和安全红线 |
| [待确认决策](docs/OPEN_QUESTIONS.md) | 需求与规划中的歧义、推荐默认项和影响阶段 |
| [变更日志](docs/CHANGELOG.md) | 每次工作引入的文档、代码和验证变化 |
| [协作规范](docs/AGENTS.md) | 进入仓库的开发者和 AI 助手需要遵守的规则 |

除需求主文档的 Word 评审稿外，其余工程文档均以 Markdown 维护，不批量转换成 Word。

## 工程入口

项目为 Vue 3 + TypeScript + Vite + Capacitor，数据层使用 SQLite 版本化迁移。当前稳定基线为 Node.js 24.15+、npm 12、Vue 3.5.48、Vue Router 5.7.7、Pinia 4.1.1、Vite 8.4.6、TypeScript 6.0.3、Vitest 5.1.2、Capacitor 9.2.1；TypeScript 采用 6.0.3 是因为当前稳定版 `vue-tsc@3.4.4` 尚不能加载 TypeScript 7 的原生编译器入口。常用命令：

| 命令 | 作用 |
| --- | --- |
| `npm install` | 安装依赖 |
| `npm run dev` | 启动浏览器开发服务器 |
| `npm run typecheck` | 执行 TypeScript 与模板类型检查 |
| `npm test` | 运行数据库迁移、业务服务、单助手参数协议/幂等闭环与浏览器 SQLite 持久化测试 |
| `npm run build` | 产出 Web 生产构建到 `dist/` |
| `npm run cap:sync` | 把构建结果同步到 Android 工程 |

主要目录：`src/database` 存放迁移、驱动与 Repository，`src/services` 存放业务写入通道，`src/views` 与 `src/components` 存放页面和导航，`android` 为 Capacitor 生成的 Android 工程，`.github/workflows` 存放构建流水线。

当前可用功能：NaviX 风格浅色/深色毛玻璃界面、四页统一胶囊搜索条与小头像、紧凑删除确认弹窗、独立滚动且底部输入栏不遮挡消息的 AI 对话、搜索置顶与可配置分类导航的备忘录首页、新建备忘录可拖动语音气泡与滑动保存、横向提醒卡片、便签详情编辑归档与拖拽、12 个系统头像与相册头像、系统设置式纵向列表、国内厂商模型预设与在线刷新、单一“备忘录助手”配置（模型、提示词、模型参数与最终只读预览）、分类配置、六套 APP 图标、智能分类确认、撤销、原生提醒、备份加密、WebDAV、统计报表、权限检查、主题导航与首次引导。

AI 助手当前形成受控闭环：用户话语只由模型理解一次并返回结构化参数；有时间的事项经 `TimeParser` 换算后写入备忘录，并自动注册一次性原生提醒；只有内容的简单记忆写入便签；缺少时间等必要参数时先追问。取消、不去了、删掉或查询时会参考当前真实事项标题做语义匹配，并识别上午/下午/晚上等模糊时段；唯一匹配直接软删除并取消原生提醒，多条候选可指定序号或直接说“都取消”批量处理已列出的候选。每次操作由 APP 生成 UUID 并写入 `assistant_operations`，业务写入或删除后回读校验，回复由 APP 的真实结果生成。AI 重复提醒、批量修改以及自然语言更新/完成暂不在这一轮闭环内，重复提醒仍可从备忘录编辑页手动设置。

提醒链路会在闹钟页打开或从系统设置返回时自动校准：选择计划时间默认开启提醒，旧版本的未来定时备忘录会补建提醒，权限不足导致的失败记录在授权后自动重试；通知权限与精确闹钟权限分项提示，电池优化仅作为可选建议。

AI 对话每条消息显示本地日期时间；标题左侧三横线打开可滚动的历史会话面板，“+ 新对话”会保留旧会话并开始空白会话。便签页左侧为“归档”图标按钮，右侧为“+ 新建便签”。

发布流程只构建签名 Release：先在 GitHub 上运行 `generate-keystore` 工作流，下载生成的 JKS 与四个值，手动填到仓库 Actions Secrets，之后推送 `main` 或手动触发 `android-build` 工作流即可下载 APK。

## 当前里程碑

1. 第一阶段：工程骨架、12 表数据库地基、导航壳与 CI/CD 已完成。
2. 第二阶段：备忘录首页、手动增删改查、统计、搜索、分类筛选与分类管理已完成。
3. 第三阶段：单一备忘录助手、受控 JSON 操作协议、时间解析、操作账本、回读校验与安全存储已完成；旧路由和多轮工具循环已移除。
4. 第四阶段：模型管理与集成提示词的“备忘录助手”配置已完成；独立智能体和提示词入口已移除。
5. 第五阶段：智能分类确认与撤销机制已完成。
6. 第六、七阶段：原生提醒、语音、备份、WebDAV、外观与整体优化已完成。
7. P2 非真机开发项已补齐：动态图标、加密备份、WebDAV 冲突比较、提示词归档。
8. 剩余：GitHub 构建与用户手动真机/真实服务验收。

## 文档生成

需求 Word 稿由脚本读取 Markdown 源文件生成。生成依赖隔离在本地 `.tools/docs-deps`，不进入版本控制。

```powershell
$env:PYTHONPATH = (Resolve-Path '.tools/docs-deps').Path
python scripts/docs/build_docx.py
```

生成后使用本机 Microsoft Word 刷新目录、页码并导出校样。校验通过的标准是：目录无未刷新域、表格不截断、页眉页脚正常、页码连续。

## 不可违反的约束

- 业务数据只经 Service 层写入 SQLite；AI 只能请求工具调用。
- 模型不得直接生成最终时间戳，由应用端 TimeParser 换算并保存时区。
- Android 提醒必须使用原生通知与精确闹钟，JS 定时器不能冒充系统提醒。
- API Key、WebDAV 密码只存安全存储，不进入配置文件、普通备份、日志或代码仓库。
- 删除、批量修改必须先预览并由用户确认；撤销和恢复必须保持数据与系统提醒一致。
