---
name: pushy-rn-bundle
description: >-
  为 esports_app 打 Pushy 原生基线（Release APK）与 RN 热更包（ppk），并按 checklist
  代跑打包命令。当用户提到 Pushy、OTA 热更、pushy bundle、打 ppk、上传基线、
  RN_BUNDLE_VERSION、热更新打包时使用。上传类命令仅在用户明确要求时执行。
---

# Pushy RN 打包（esports_app / Android）

工作目录固定：`d:\PZDJ\esports_app`。中国区只用 **Pushy**（`pushy` CLI），不要混用 Cresc。当前仅 Android。

权威文档（细节以文档为准）：
- `esports_app/OTA热更新Pushy打包说明.md`
- `esports_app/OTA热更新说明.md`（业务门禁）
- `esports_app/scripts/BUILD_APK.md`（APK 构建）

## 硬性规则

1. **可代跑**：环境检查、改 `RN_BUNDLE_VERSION`、`npm run build:apk*`、`pushy bundle` 可由 agent 执行。
2. **上传需明示**：下列命令**禁止**在用户未明确说「上传 / upload / 发布到 Pushy」时执行：
   - `pushy uploadApk`
   - `pushy uploadAab`
   - `pushy publish`
3. 热更 **不能** 带原生变更；改了原生/依赖/权限/Gradle → 必须走基线流程，不能只打 ppk。
4. 验证必须用 **Release** 包；Debug 通常无法真正切换 bundle。
5. 不要删除根目录 `index.js`（Expo Router 入口转发），否则 `pushy bundle` 会失败。

## 先判断走哪条线

| 场景 | 流程 |
|------|------|
| 新发安装包；改了原生 / 依赖 / 权限 / Gradle | **A. 原生基线** |
| 只改 JS、样式、图片等 RN 资源 | **B. 热更包 ppk** |
| 两者都有 | 先 A，再按需 B |

不确定时先问用户：本次是否含原生变更？

---

## 环境检查（两条线共用，首次或失败时跑）

```powershell
cd d:\PZDJ\esports_app
pushy version
pushy selectApp --platform android
```

- `pushy` 不存在 → `npm i -g react-native-update-cli`，再开终端。
- 未登录 → 提示用户执行 `pushy login`（交互登录，agent 不代填凭证）。
- 核对 `update.json` 的 `android.appId` / `appKey` 与 `src/features/ota/pushy-client.ts`、控制台为同一应用。

---

## A. 原生基线

### A1. 打 Release APK（可代跑）

```powershell
cd d:\PZDJ\esports_app

# 正式环境 ARM64（常用）
npm run build:apk

# 测试环境
npm run build:apk:test
```

产物在 `apks/`，例如 `apks/熊猫电竞-1.0.0-arm64-xxxxxxxx.apk`。  
首次无签名：`npm run build:apk:init-signing`（目录 `.android-signing/` 已 gitignore）。

### A2. 上传基线（仅用户明确要求时）

用户说了「上传基线 / uploadApk / 上传这份 APK」之后才执行：

```powershell
cd d:\PZDJ\esports_app
pushy uploadApk apks\<确切文件名>.apk
```

AAB 时用 `pushy uploadAab <file.aab>`。  
**必须**上传即将分发的那份构建产物（禁止中间重签、再编、裁剪后再传）。

完成后提醒用户：分发该 APK；若还有纯 JS 热更再走 B。

---

## B. 热更包 ppk

### B1. 发版前改业务版号（可代跑）

编辑 `src/features/ota/rn-bundle-version.ts`：

```ts
export const RN_BUNDLE_VERSION = N; // 每次热更 +1
```

读取当前值后 **+1** 写回，保证打进 ppk 的常量已更新。向用户报出新旧版号。

### B2. 打包（可代跑；默认自动走这条）

```powershell
cd d:\PZDJ\esports_app
pushy bundle --platform android
```

- 交互提示以本机 CLI 为准；若拆成「先出 ppk 再发布」，**不要**自动 `pushy publish`，除非用户明确要求发布/上传。
- CI 非交互可参考：`$env:NO_INTERACTIVE='true'; pushy bundle --platform android`（开关以 `pushy --help` 为准）。

### B3. 控制台与门禁（提醒用户手动）

打包成功后输出提醒（agent 不能代点控制台 / 不能擅自改远端配置，除非用户另开任务并明确授权）：

1. Pushy 控制台：将本次热更 **绑定** 到目标原生基线（对应已 uploadApk 的壳）。
2. 配置中心 `pzdj_app_rn_update_config`：把 `version` 调到与本地 `RN_BUNDLE_VERSION` **相同**（推荐在绑定完成后再改）。

推荐顺序：**改版号 → pushy bundle → 控制台绑定 → 再提高远端 version**。

---

## Checklist（执行时勾选）

### A. 全新 / 原生有变更

- [ ] 完成原生与 JS 改动
- [ ] `npm run build:apk`（或 test 脚本）
- [ ] （用户明示后）`pushy uploadApk <产物.apk>`
- [ ] 分发该 APK
- [ ] （若还有纯 JS 热更）再走 B

### B. 仅 JS/资源热更

- [ ] `RN_BUNDLE_VERSION` +1
- [ ] `pushy bundle --platform android`
- [ ] （用户明示后）`pushy publish`（仅当 CLI 要求分步发布）
- [ ] 提醒：控制台绑定基线
- [ ] 提醒：配置中心 `version` = 本地常量
- [ ] 提醒：用 Release 旧壳验证（默认 `silentAndLater`）

---

## 常见失败速查

| 现象 | 处理 |
|------|------|
| `pushy` 不存在 | 全局安装 CLI，重开终端 |
| Debug 不更新 | 换 Release |
| 检查更新无包 | 基线已上传 + ppk 已绑定 + 远端 version > 用户包内版号 |
| `unknownBundle` | 把对应分发 APK 再 uploadApk（需用户明示） |
| 改了原生却只发 ppk | 无效；重打 APK 并上传基线 |
| `Unable to resolve module ./index` | 恢复根目录 `index.js` |

## 相关路径

| 路径 | 说明 |
|------|------|
| `update.json` | Pushy Android appId / appKey |
| `src/features/ota/pushy-client.ts` | 客户端初始化 |
| `src/features/ota/rn-bundle-version.ts` | 本地热更业务版号 |
| `index.js` | Pushy CLI 入口（转发 expo-router） |
