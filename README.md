# AI 备忘录（AI-Memo）

本地优先的 Android AI 备忘录应用：用自然语言记录、修改、查询和完成事项，由应用负责数据、提醒、分类与操作安全。

> 当前状态：第一阶段工程与数据库主体已完成，本地检查通过。Android 原生构建与 CI 远程验证等待 JDK/SDK 环境或 GitHub Runner。详见 [项目状态](docs/PROJECT_STATUS.md)。

## 产品基线

| 项目 | 基线 |
| --- | --- |
| 产品名称 | AI备忘录 |
| Android 包名 | top.wangshui898.aimemo |
| 需求版本 | V4.3（预设智能体与提示词优化版） |
| 产品形态 | Android 优先，无注册登录，不依赖外部 Dify / Agent 后端 |
| 技术路线 | Vue 3 + TypeScript + Vite + Capacitor + SQLite |
| 构建路线 | GitHub + GitHub Actions，Node.js 20 / JDK 21 / Android SDK 35 |

## 文档入口

| 文档 | 用途 |
| --- | --- |
| [产品需求 Word 版](docs/deliverables/AI智能备忘录产品需求与技术实施方案V4.3.docx) | 适合评审、打印和批注的 18 页排版稿，目录与页码已刷新 |
| [产品需求 Markdown 源](docs/requirements/AI智能备忘录开发需求v4.3.md) | 需求的权威源文件；修改需求先改这里，再重新生成 Word 稿 |
| [开发进度](docs/planning/DEVELOPMENT_PROGRESS.md) | 原始阶段追踪表；阶段编号尚待与 V4.3 对齐 |
| [项目状态](docs/PROJECT_STATUS.md) | 已完成、进行中、未开始和当前阻塞 |
| [架构基线](docs/ARCHITECTURE.md) | 技术边界、逻辑分层、数据不变量和安全红线 |
| [待确认决策](docs/OPEN_QUESTIONS.md) | 需求与规划中的歧义、推荐默认项和影响阶段 |
| [变更日志](docs/CHANGELOG.md) | 每次工作引入的文档、代码和验证变化 |
| [协作规范](docs/AGENTS.md) | 进入仓库的开发者和 AI 助手需要遵守的规则 |

除需求主文档的 Word 评审稿外，其余工程文档均以 Markdown 维护，不批量转换成 Word。

## 工程入口

项目为 Vue 3 + TypeScript + Vite + Capacitor，数据层使用 SQLite 版本化迁移。常用命令：

| 命令 | 作用 |
| --- | --- |
| `npm install` | 安装依赖 |
| `npm run dev` | 启动浏览器开发服务器 |
| `npm run typecheck` | 执行 TypeScript 与模板类型检查 |
| `npm test` | 运行数据库迁移和服务测试 |
| `npm run build` | 产出 Web 生产构建到 `dist/` |
| `npm run cap:sync` | 把构建结果同步到 Android 工程 |

主要目录：`src/database` 存放迁移、驱动与 Repository，`src/services` 存放业务写入通道，`src/views` 与 `src/components` 存放页面和导航，`android` 为 Capacitor 生成的 Android 工程，`.github/workflows` 存放构建流水线。

发布流程只构建签名 Release：先在 GitHub 上运行 `generate-keystore` 工作流，下载生成的 JKS 与四个值，手动填到仓库 Actions Secrets，之后推送 `main` 或手动触发 `android-build` 工作流即可下载 APK。

## 当前里程碑

1. 阅读并核对 V4.3 需求与原始规划文档。
2. 建立 `docs/` 分类、受控需求源和 Word 评审稿生成脚本。
3. 确认阶段路线与第一阶段数据基线，然后初始化工程并实施第一阶段。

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
