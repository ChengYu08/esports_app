---
name: git-new-branch-track-self
description: 在指定 git 仓库从用户选择的基线分支创建新分支，并立即 push -u 使上游跟踪自身（origin/<同名分支>），禁止跟踪 test/main 等其他分支。适用于 PZDJ 工作区内任意子仓库。在用户要求新建分支、切出功能分支、分支 track 自己、不要 track test，或点名本 skill 时使用。
---

# 新建分支并 Track 自身

## 适用范围

PZDJ 工作区内任意独立 git 仓库（如 `esports_app`、`pzdj-admin`、`pzdj-pc`、`pzdj-service`、`pzdj-task-service` 等）。目标仓库不明确时先问用户。

## 硬性约束

1. **必须先问清**：新分支名（完全由用户输入，无固定前缀）+ 基线分支（从当前仓库本地/远程分支列表中选）。
2. **未确认前不执行** `checkout -b` / `push`。
3. 创建后**立即** `git push -u origin <新分支>`，使上游为 `origin/<新分支>`。
4. **禁止**把上游设成 `origin/test`、`origin/main` 或其他非同名分支。
5. 不自动 commit、不 merge、不改工作区未提交内容（有冲突/脏状态先告知用户再决定是否继续）。

## 工作流程

### 1. 确认仓库

在目标目录执行 `git rev-parse --show-toplevel`，确认是独立仓库；多仓库场景列出候选让用户选。

### 2. 收集分支并提问（未齐信息不往下走）

并行收集：

```bash
git status -sb
git branch -vv
git branch -r
```

向用户确认两项（缺一不可）：

| 项 | 规则 |
|----|------|
| 新分支名 | 用户原样输入；若本地或远程已存在同名分支，停止并告知 |
| 基线分支 | 展示本地分支 + 远程分支（去掉 `origin/HEAD`）；用户选一个。远程基线用 `origin/xxx` 形式 |

### 3. 切出新分支

```bash
git fetch origin
git checkout -b <新分支名> <基线分支>
```

- 基线为远程分支时：`git checkout -b <新分支名> origin/<基线>`
- 若工作区有未提交改动可能被带上新分支：先提醒用户；用户确认后再继续

### 4. 立即推送并跟踪自身

```bash
git push -u origin HEAD:<新分支名>
```

远程已有同名分支时：停止，询问是改名、覆盖策略，还是改为仅 `git branch -u origin/<新分支名>`（仅当用户明确要求时才强制推送）。

### 5. 校验

```bash
git status -sb
git rev-parse --abbrev-ref --symbolic-full-name '@{u}'
```

**Shell 注意（Windows PowerShell）**：`@{u}` 必须写成 `'@{u}'`（单引号）。PowerShell 会把未加引号的 `@{...}` 解析成哈希表字面量，导致整条命令在执行前就失败；bash/zsh 下加单引号同样合法。

期望：`## <新分支名>...origin/<新分支名>`，且 upstream 为 `origin/<新分支名>`。  
若仍指向其他分支（常见于 `checkout -b` 远程基线时自动 track 了 `origin/<基线>`）：立刻 `git branch -u origin/<新分支名>` 并再次校验。

### 6. 向用户汇报

简要说明：仓库路径、基线、新分支名、上游跟踪结果。

## 仅修正已有分支上游（可选）

用户只要「当前分支 track 自己、不要 track xxx」，且不新建分支时：

1. 确认当前分支名
2. 若远程无同名分支：`git push -u origin HEAD`
3. 若远程已有：`git branch -u origin/<当前分支名>`
4. 按「校验」步骤确认

## 禁止

- 不擅自假设基线为 `test` / `main`
- 不把新分支 upstream 设为基线远程（例如从 `test` 切出却 `track origin/test`）
- 不在未询问分支名/基线时直接执行切分支
- 不执行 `push --force`（除非用户明确要求）
