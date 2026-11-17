# Pushy 打包说明（esports_app / Android）

本文说明如何为本项目打 **原生基线** 与 **热更包（ppk）** 并发布到 Pushy。  
业务门禁（`RN_BUNDLE_VERSION` / `pzdj_app_rn_update_config`）见 [OTA热更新说明.md](./OTA热更新说明.md)。

> 当前仅 Android；中国区服务用 **Pushy**（`pushy` CLI + `new Pushy(...)`），不要混用 Cresc。

---

## 1. 环境准备（一次性）

本地构建要求 Node.js 22+、已安装项目依赖和全局 Pushy CLI；以下登录、选择应用仅在准备上传时需要，`npm run build:ppk` 本身不要求登录。

```bash
# 全局安装 CLI（不要用 npx 替代日常命令）
npm i -g react-native-update-cli

pushy login
pushy version
```

进入项目根目录，确认应用已绑定：

```bash
cd d:\PZDJ\esports_app

# 查看 / 选择 Android 应用（应与 update.json 一致）
pushy selectApp --platform android
```

项目已提交 [`update.json`](./update.json)，示例字段：

```json
{
  "android": {
    "appId": 34179,
    "appKey": "..."
  }
}
```

`appKey` 必须与 `src/features/ota/pushy-client.ts`、Pushy 控制台为同一应用。

依赖：`react-native-update`（见 `package.json`）。热更验证请用 **Release** 包；Debug 通常无法真正切换 bundle。

---

## 2. 两种产物

| 产物 | 何时需要 | 怎么做 |
|------|----------|--------|
| **原生基线** | 新发安装包；改了原生代码 / 依赖 / 权限 / Gradle 等 | 打 Release APK → `pushy uploadApk` |
| **热更包 ppk** | 只改 JS、样式、图片等 RN 资源 | `npm run build:ppk`（只构建；上传单独执行） |

规则：

- 热更 **不能** 带上原生变更。
- 发给用户的 APK 与上传基线的 APK 必须是 **同一份构建产物**（不要中间重签、再编、裁剪后再传）。
- 改过原生或内置 JS 后，应重新上传基线；同版本反复重打但不上传基线容易出现 `unknownBundle`，客户端会退回全量下载兜底。

---

## 3. 打 Release APK（基线原料）

使用项目脚本（详见 [scripts/BUILD_APK.md](./scripts/BUILD_APK.md)）：

```bash
cd d:\PZDJ\esports_app

# 正式环境 ARM64（常用）
npm run build:apk

# 测试环境
npm run build:apk:test
```

产物目录：`apks/`，例如：

```text
apks/盼之电竞-1.0.0-arm64-202610201430.apk
```

首次需签名目录 `.android-signing/`（已 gitignore），可用：

```bash
npm run build:apk:init-signing
```

---

## 4. 上传原生基线

```bash
cd d:\PZDJ\esports_app

# 将「即将分发」的那份 APK 原样上传
pushy uploadApk apks\盼之电竞-1.0.0-arm64-xxxxxxxx.apk
```

若使用 AAB：

```bash
pushy uploadAab <file.aab>
```

同一业务版本若同时有 APK / AAB，应在同一次 Gradle 构建中产出并分别上传。

上传成功后，该壳上的内置 JS 会在 Pushy 登记为基线，后续热更包需绑定到对应基线。

---

## 5. 打热更包并发布

### 5.1 发版前改业务版号

编辑 `src/features/ota/rn-bundle-version.ts`：

```ts
export const RN_BUNDLE_VERSION = 2; // 每次热更 +1
```

保证本次打进 ppk 的常量已更新。

### 5.2 本地打包（固定 minify=false）

在项目根执行：

```bash
cd d:\PZDJ\esports_app
# 正式接口（默认）
npm run build:ppk

# 测试接口，仍然构建 Release bundle
npm run build:ppk -- --env test
# 等价快捷命令：npm run build:ppk:test
```

说明：

- 入口为 `scripts/build_ppk.cjs`，从仓库根目录解析路径；支持 Windows、macOS、Linux，要求 Node.js 22+、已安装项目依赖和全局 `react-native-update-cli`（已验证 2.29.3）。无需 Android 编译工具链或 Pushy 登录态即可本地打包。
- 固定调用 Expo `export:embed --dev false --minify false`；按 `--env` 读取 `.env.production` / `.env.development` 的 `EXPO_PUBLIC_*`，清除 shell 中残留的同名前缀变量，固定构建进程 `NODE_ENV=production`。不改写 `.env*.local`，不输出凭据。
- 检查**最终 Metro JS**：带默认值、解构或 rest 参数的 async 箭头函数会中止构建，给出文件、行列和原因；解析失败也不放行。独立复查可运行 `node scripts/check-ota-async-arrows.cjs <Metro-JS路径>`。
- 检查通过后使用项目 Hermes 编译器 `-O` 编译，并合成最终 source map；默认 `hermesBase=none`，不依赖历史 APK、PPK、缓存或远端基线，也不关闭 Hermes 优化。
- 每次使用 `.pushy/local-builds/` 下的独立目录，避免旧资源混入。PPK、匹配的 `.ppk.map` 和记录参数、工具版本、提交号、校验和的 `.ppk.json` 输出到 `.pushy/output/`。source map 与原始 Metro JS 不打进 PPK；保留在本地用于排障。
- 脚本不改 `RN_BUNDLE_VERSION`，不提交代码，不上传、不绑定基线、不改远端配置。命令不接受 minify 覆盖、历史基线或发布参数。
- 使用全局 Pushy CLI 的本地编译/打包接口，启动时检查是否存在；升级 CLI 后需重新验证。不支持时直接失败，不回退到默认 `pushy bundle`。

**禁止直接用默认 `pushy bundle --platform android` 替代此入口。** 本项目 Expo 57 / Hermes 组合已复现：默认 Metro minify 把带默认参数的 async 对象方法改写为 async 箭头函数，命中 [Hermes #1761](https://github.com/facebook/hermes/issues/1761)，造成 `await` 提前拿到 `undefined`，三种登录都可能报 `Cannot read property 'success' of undefined`。当前已验证的规避方式是显式 `minify=false`；本机 CLI 2.29.3 没有透传 minify，不能假设额外追加 `--minify false` 就有效。

需要上传时，取得明确授权后**另行**执行，使用本次输出的确切文件：

```bash
pushy publish <本次输出的.ppk> --platform android
```

本地构建始终保留 source map；若需上传源码映射，应单独确认授权并显式传 `--sourcemap <本次.ppk.map>`。不要因打包成功就自动发布。CI 同样使用 `npm run build:ppk`，无需交互。

### 5.3 绑定基线

在 Pushy 控制台将本次热更绑定到目标原生基线（对应已 `uploadApk` 的壳版本）。  
未绑定则装了该壳的用户拉不到包。

### 5.4 打开业务门禁

Pushy 发布完成后再改配置中心 `pzdj_app_rn_update_config`，例如：

```json
{
  "version": 2,
  "updateStrategy": "silentAndLater"
}
```

**推荐顺序**：改 `RN_BUNDLE_VERSION` → `npm run build:ppk` → 授权后上传 → 目标 Release 旧壳扫码、彻底结束进程再启动，验证一键/密码/验证码登录 → 控制台绑定 → 再提高远端 `version`。

---

## 6. Expo 入口注意

`package.json` 的 `main` 为 `expo-router/entry`。项目 PPK 脚本显式使用根目录 `index.js`，该文件转发到 Expo Router：

```js
// index.js
import "expo-router/entry";
```

不要删除该文件，否则 PPK 构建会找不到入口。

---

## 7. 推荐 checklist

### A. 全新 / 原生有变更

1. [ ] 完成原生与 JS 改动  
2. [ ] `npm run build:apk`（或 test 对应脚本）  
3. [ ] `pushy uploadApk <产物.apk>`  
4. [ ] 分发该 APK 给测试 / 用户  
5. [ ] （若同时有纯 JS 热更）再走小节 B

### B. 仅 JS/资源热更

1. [ ] `RN_BUNDLE_VERSION` +1  
2. [ ] `npm run build:ppk`，确认危险语法检查通过，保留 PPK / map / 构建记录
3. [ ] 明确授权后上传，用目标 **Release** 旧壳扫码 → 结束进程 → 重开，验证三种登录
4. [ ] Pushy 控制台绑定已验证基线
5. [ ] 配置中心 `version` 调到与本地常量相同，验证门禁和 `silentAndLater`

---

## 8. 常见问题

| 现象 | 处理 |
|------|------|
| `pushy` 命令不存在 | `npm i -g react-native-update-cli`，重新开终端 |
| Debug 包不更新 | 换 Release 安装包验证 |
| 检查更新无包 | 确认基线已上传、ppk 已绑定该基线、远端 `version` 大于用户包内 `RN_BUNDLE_VERSION`、配置已启用 |
| `unknownBundle` | 当前安装的内置 JS 未登记；把对应分发 APK 再 `uploadApk` |
| 改了原生却只发了 ppk | 无效；必须重新打 APK 并上传基线 |
| 登录 / 选错应用 | `pushy login`、`pushy selectApp --platform android`，核对 `update.json` |
| 热更后登录报 `success of undefined` | 确认使用 `npm run build:ppk`、最终 JS 检查通过、`metroMinify=false`；不要只给响应加空值兜底 |
| 危险 async 箭头函数检查失败 | 按报告行列定位生成的 JS，检查新增转译/压缩插件，修正后重新完整构建；不得跳过检查 |
| 全局 CLI 本地接口不兼容 | 对照构建记录中的 CLI 版本恢复/验证兼容版本，不回退到默认打包命令 |

查看本机命令帮助：

```bash
npm run build:ppk -- --help
```

---

## 9. 相关文件

| 路径 | 说明 |
|------|------|
| `update.json` | Pushy Android `appId` / `appKey` |
| `src/features/ota/pushy-client.ts` | Pushy 客户端初始化 |
| `src/features/ota/rn-bundle-version.ts` | 本地热更业务版号 |
| `scripts/BUILD_APK.md` | Release APK 构建 |
| `scripts/build_ppk.cjs` | 本地 PPK 构建；固定 minify=false，默认无 Hermes base |
| `scripts/check-ota-async-arrows.cjs` | 最终 Metro JS 危险语法检查 |
| `scripts/build-ppk.test.cjs` | 运行 `node --test scripts/build-ppk.test.cjs` 验证检查器和参数/环境隔离 |
| `OTA热更新说明.md` | 配置门禁与运营约定 |
| 
