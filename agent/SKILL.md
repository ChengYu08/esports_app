---
name: pushy-rn-bundle
description: >-
  为 esports_app 构建 Pushy 原生基线（Release APK）与 RN 热更包（ppk），
  使用项目 build:ppk 固定 minify=false 并检查危险 async 箭头函数。
  用户提到 Pushy、OTA 热更、打 ppk、上传基线、RN_BUNDLE_VERSION 或热更新打包时使用。
  上传命令仅在用户明确要求时执行。
---

# esports_app 的 Pushy 打包

在工作区 `esports_app` 仓库根目录执行。中国区使用 Pushy，不混用 Cresc；本项目 PPK 仅面向 Android。

先阅读仓库中的权威说明：
- `OTA热更新Pushy打包说明.md`：PPK 构建与发布。
- `OTA热更新说明.md`：业务版号及远端门禁。
- `scripts/BUILD_APK.md`：Release APK 构建。

## 项目约束

1. **PPK 必须使用 `npm run build:ppk`**，测试接口用 `npm run build:ppk -- --env test`。不要回退到默认 `pushy bundle`，也不要认为额外传入 `pushy bundle --minify false` 就能生效。
2. 项目入口固定 Expo `--dev false --minify false`，对最终 Metro JS 做危险语法检查，再使用 Hermes `-O` 编译并合成 source map。默认 `hermesBase=none`，不依赖某次 APK/PPK、本机绝对路径、缓存或远端基线。
3. 检查器拒绝带默认值、解构或 rest 参数的 async 箭头函数，解析失败也中止。不得跳过检查，或只给 `response.success` 加空值兜底掩盖问题。
4. `npm run build:ppk` **只做本地构建**，不改版号、不提交、不上传、不绑定安装包、不调整远端配置。`pushy uploadApk`、`pushy uploadAab`、`pushy publish` 等外部写操作须有明确上传/发布授权；用户要求“仅本地”时不执行。
5. 原生代码、原生依赖、权限或 Gradle 变更不能仅靠 PPK 交付，需要新基线。保留根目录 `index.js` 入口。
6. 热更验证使用目标 **Release 旧壳**，实际更新后彻底结束进程、重开，再验证一键、密码、验证码登录。不能以 Debug 正常或页面样式变化作为登录回归通过。

这些构建约束来自本项目已复现问题：Metro minifier 会把带默认参数的 async 对象方法改成 async 箭头函数，绕过先前的 Babel 规避，触发 [Hermes #1761](https://github.com/facebook/hermes/issues/1761)，导致 `await` 提前得到 `undefined`。同基线的 `minify=false` PPK 已验证可恢复登录。未来升级工具链后仍须回归再评估，不把此约束推广到无关项目。

## 选择流程

- 含原生变更或发布新安装包：先走原生基线流程。
- 仅 JS、样式、RN 图片资源：走 PPK。
- 先检查 Git 状态与目标基线差异，保留用户已有修改。用户只要求改脚本、排查或本地验证时，不擅自递增业务版号。

## 原生基线

```powershell
npm run build:apk          # 正式接口 ARM64
npm run build:apk:test     # 测试接口 ARM64
```

产物在 `apks/`。首次签名按 `scripts/BUILD_APK.md` 处理。

只有获得上传授权后才执行：

```powershell
pushy uploadApk apks/<确切产物>.apk
```

上传与分发必须是同一份构建产物，不在中间重签、裁剪或重新构建。

## PPK 本地构建

1. 真正准备发版时先读取 `src/features/ota/rn-bundle-version.ts`，按既有版号递增规则更新并报告新旧值；构建脚本自身不会递增。
2. 确认 Node.js 22+、项目依赖已安装、全局 `react-native-update-cli` 已安装。项目脚本通过当前 npm 的全局目录动态定位 CLI 本地编译/打包接口；已验证 CLI 2.29.3。接口缺失则停止并说明兼容性，不静默换用默认打包流程。
3. 执行以下命令之一，不使用 `npx` 或项目内安装 CLI 替代全局 Pushy。

```powershell
npm run build:ppk
npm run build:ppk -- --env test
# 测试快捷入口：npm run build:ppk:test
```

脚本固定 `NODE_ENV=production`，只从所选 `.env.production` / `.env.development` 载入 `EXPO_PUBLIC_*`，清除 shell 残留值，不改写 `.env*.local`。测试接口也生成 Release bundle。

每次独立工作目录位于 `.pushy/local-builds/`，产物位于 `.pushy/output/`：
- `android-<env>-<时间>-<随机后缀>.ppk`
- 同名 `.ppk.map`：本地保留的最终 source map，不打入 PPK。
- 同名 `.ppk.json`：minify、危险语法检查、HBC、工具版本、Git 提交、校验和等记录。

确认控制台显示 `minify=false`、危险语法 0 个及输出路径。构建失败不继续上传；不要拿旧目录中的产物冒充本次成功结果。

脚本修改后可运行：

```powershell
node --test scripts/build-ppk.test.cjs
npm run check
npm run lint
```

独立检查某份最终 Metro JS：

```powershell
node scripts/check-ota-async-arrows.cjs <Metro-JS路径>
```

## 上传与门禁（另需明确授权）

本地构建不需要 Pushy 登录；真正上传时才检查 `pushy version`、登录状态、`update.json` 和目标应用。不要替用户填写登录凭据。

授权后仅上传本次确切产物：

```powershell
pushy publish <本次输出的.ppk> --platform android
```

若需上传源码映射，应确认授权并显式加 `--sourcemap <本次.ppk.map>`；未获授权时 source map 保留本地。

推荐顺序：**递增本地版号 → `npm run build:ppk` → 授权后上传 → 目标 Release 旧壳扫码/重开验证三种登录 → 绑定目标基线 → 调整远端门禁 version**。远端键为 `pzdj_app_rn_update_config`；version 与 `RN_BUNDLE_VERSION` 对齐。未获远端配置修改授权时，仅说明操作，不代改。

## 失败处理

| 现象 | 处理 |
|---|---|
| 危险 async 箭头函数 | 按行列检查最终 Metro JS 与转译/压缩配置，修正后完整重建；不绕过检查 |
| 热更后登录 `success of undefined` | 核对 PPK 构建记录是否 `metroMinify=false`，检查匹配 hash 的堆栈与响应时序 |
| 全局 CLI 接口不兼容 | 对照构建记录验证/恢复兼容 CLI；不得静默退回默认 `pushy bundle` |
| 检查更新无包 | 确认应用、目标基线、绑定关系与业务门禁；本地构建不会自动完成它们 |
| `unknownBundle` | 明确授权后，将实际分发 APK 原样上传基线 |
| 原生变更仅发了 PPK | 构建并发布新原生基线 |
| Debug 看不到真正切换 | 使用目标 Release 包验证 |
