---
name: git-weekly-report
description: >-
  从 PZDJ 工作区多个 git 仓库的提交记录按作者语义聚类，产出中文周报摘要与 Canvas。
  当用户提到周报、本周做了什么、分析 git 提交、工作总结、提交归类，
  或点名 git-weekly-report 时使用。
---

# Git 周报（提交归类）

从工作区内一个或多个 git 仓拉取指定作者、指定时间段的提交，按 **commit message 语义** 聚成任务主题，输出 **聊天中文摘要 + Canvas**。

## 默认参数

| 项    | 默认                                                            | 可覆盖                                              |
| ----- | --------------------------------------------------------------- | --------------------------------------------------- |
| 作者  | `lizhi\|李志`（含 `liyzay@163.com` / `lizhi@pzds.com`）         | 用户指定其它 author 模式                            |
| 时间  | **本周**（周一 00:00～下周一 00:00，`Asia/Shanghai`）           | 用户指定「近 N 天 / 本月 / YYYY-MM-DD～YYYY-MM-DD」 |
| 仓库  | 工作区根下**多个**含 `.git` 的子目录（及根目录本身若是 git 仓） | 用户 `@路径` 或点名仓名则只扫那些                   |
| Merge | **排除**纯 merge（`--no-merges`）                               | 一般不改；用户明确要求才含 merge                    |

PZDJ 常见子仓（扫描时以实际存在 `.git` 为准）：`esports_app`、`pzdj-admin`、`pzdj-pc`、`pzdj-service`、`pzdj-task-service` 等。

## 触发条件

- 「周报」「本周做了什么」「分析提交」「工作总结」「git 周报」
- 点名本 skill：`git-weekly-report`

## 工作流程

复制清单并推进：

```
周报进度:
- [ ] 1. 解析参数（作者 / 时间 / 仓库范围）
- [ ] 2. 发现 git 仓并拉取提交
- [ ] 3. 按 message 语义聚类成任务主题
- [ ] 4. 写 Canvas
- [ ] 5. 聊天输出中文摘要（指向 Canvas）
```

### 1. 解析参数

- **时间**：未说明 → 本周。用本地日期推算本周一～周日；`--since` / `--until` 用 `YYYY-MM-DD`（until 取区间结束日的次日，避免漏当天末笔）。
- **作者**：未说明 → 默认上表。`--author` 用正则：`lizhi\|李志`（PowerShell 注意转义）。
- **仓库**：用户指定路径/仓名 → 仅那些；否则扫描工作区根：根目录有 `.git` 则计入，再检查**一级子目录**是否含 `.git`。

### 2. 拉取提交

对每个仓在其根目录执行（Windows PowerShell 示例）：

```powershell
git log --since="YYYY-MM-DD" --until="YYYY-MM-DD" --author="lizhi|李志" --no-merges --pretty=format:"%h|%ad|%an|%ae|%s" --date=format:"%Y-%m-%d %H:%M"
```

另取按日计数（非 merge）：

```powershell
git log --since="..." --until="..." --author="lizhi|李志" --no-merges --pretty=format:"%ad" --date=format:"%Y-%m-%d"
```

记录：各仓有效提交数、合计、按日分布。无提交的仓在摘要里一句带过或省略，勿编造。

### 3. 语义聚类（仅 message）

- **只根据 commit subject（及必要时完整 message）** 归类，不读 diff、不按文件路径聚类。
- 排除纯 merge；保留以 `feat:` / `fix:` / `merge:` 等为说明的非 merge 提交。
- 聚成 **3～7 个任务主题**（按业务含义，如「支付」「热更新」「开黑房」「全局通知」），每主题下列要点（改写为可读任务描述，勿堆砌原始 hash）。
- 可附「按日速览」：每日一句焦点。

### 4. Canvas（必须）

- 路径：工作区 `canvases/`（如 `…/projects/<workspace>/canvases/`），文件名如 `git-weekly-report-YYYYMMDD.canvas.tsx`。
- 遵循 `cursor/canvas` skill：仅从 `cursor/canvas` 导入；有数据才渲染；图表带标题与数据来源说明。
- 建议内容：统计 Stat（有效提交 / 仓数 / 主题数 / 峰值日）→ 按日 BarChart → 主题卡片列表 → 按日 Table。
- 多仓时在标题或 caption 标明仓库列表与时间范围、作者。

### 5. 聊天摘要

用中文，简洁：

1. 一行总览：时间范围、作者、仓数、有效提交数。
2. 各任务主题 bullet（与 Canvas 一致，可更短）。
3. 提示打开旁侧 Canvas。

不要大段粘贴原始 `git log`。

## 输出约束

- 语言：**中文**。
- **禁止**为凑数编造未出现的提交或主题。
- **禁止**默认执行 `git commit` / `push` 等写操作；本 skill 只读。
- 若零提交：说明时间范围与作者下无记录，不出空 Canvas。

## 示例触发

- 「出一份周报」
- 「@esports_app 分析本周 lizhi 做了哪些任务」
- 「看下本月各仓提交归类，时间 2026-10-01 到 10-31」
