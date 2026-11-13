# Pushy 热更登录异常排查与构建修复总结

日期：2026-11-13  
项目：`esports_app`（Android / Expo / Hermes / Pushy）

## 1. 结论

本次登录异常由 **PPK 与 APK 的 Metro minify 参数不同**触发。

APK 的 Hermes 构建传入 `--minify false`；当时使用的 Pushy CLI 未传入该参数，Expo 在 `--dev false` 下默认开启 Metro minify。压缩器把带默认参数的 async 对象方法转换为 async 箭头函数，触发当前 Hermes 编译器中的已知缺陷，使 `await` 提前得到 `undefined`，最终读取 `response.success` 时抛出 TypeError。

同一基线、相同业务代码、同一台手机的对照验证表明：**显式关闭 Metro minify 后，通过 Pushy 热更并重启，登录恢复正常。**

正式规避方案已迁入项目：统一使用 `npm run build:ppk`，固定 `minify=false`，并在 Hermes 编译前检查最终 Metro JS 中的危险 async 箭头函数。

## 2. 问题现象与复现条件

- App 原生基线提交：`da4049d8ff83c89018be7d01869a6190b0c36163`。
- 最初在最新 `prod` 热更后，一键、账号密码、验证码登录均出现包含 `Cannot read property 'success' of undefined` 的错误。
- 后续切到 `rn-ota-test`，HEAD 即上述基线，仅修改 `RN_BUNDLE_VERSION`，使用默认 `pushy bundle` 打包。
- 在 Pushy 后台扫码指定测试版本、结束 App 进程并重开，仍能复现。
- 页面改动能够生效，因此需要区分“热更已加载”和“加载后的 JS 运行正确”。

这次同基线最小变更复现，排除了最初对后续业务提交，特别是新增 `PZPlatform` 请求头的怀疑。

## 3. 登录调用链与真机证据

三种登录方式均先调用 SSO，随后进入相同的业务登录流程：

```text
一键 / 密码 / 验证码登录
  → POST /api/auth/oauth2/token
  → 返回 SSO access_token、id_token
  → POST /client/v1/user/public/login/idtoken
  → 返回业务 data.token
  → POST /client/v1/user/login/info
  → 保存业务登录态
```

主要代码位置：

| 位置 | 职责 |
|---|---|
| [`packages/sso-sdk/src/client.ts`](../packages/sso-sdk/src/client.ts) | SSO 请求、三种登录方式及 token 响应处理 |
| [`src/features/auth/client-auth-flow.ts`](../src/features/auth/client-auth-flow.ts) | SSO token 换业务 token、获取当前用户、保存登录态 |
| [`src/features/auth/client-auth.contract.ts`](../src/features/auth/client-auth.contract.ts) | `exchangeIdToken`、业务响应解包及 `response.success` 校验 |
| [`src/core/network/api-client.ts`](../src/core/network/api-client.ts) | 业务 Axios 请求与响应处理 |

诊断测试包只记录响应结构、必要字段存在性及错误堆栈，未记录账号、密码或 token 内容。真机记录显示：

1. SSO 接口返回 HTTP 200，根对象中存在 `access_token` 与 `id_token`。
2. `exchangeIdToken` 发起业务登录请求。
3. **业务响应尚未返回时**，调用链已在 `client-auth.contract.ts:74` 读取 `response.success` 处抛出 TypeError。
4. 随后业务接口正常返回 HTTP 200，响应包络包含 `success: true` 和业务数据。
5. Axios 转换后的响应体也是正常对象。

这些证据将问题定位到异步等待的编译行为。多个 Axios 实例不是本次故障原因；SSO token 接口和业务接口都能实际返回正确数据。

## 4. 具体根因

### 4.1 压缩器重新生成了危险函数形态

原始业务代码为对象方法：

```js
async exchangeIdToken(idToken, registerWay = 'SMS_CODE') {
  return requireData(await requester(
    '/client/v1/user/public/login/idtoken',
    { method: 'POST', body: { action: { idToken, registerWay } } },
  ));
}
```

最终压缩 JS 中变为类似以下形态：

```js
exchangeIdToken: async (token, way = 'SMS_CODE') =>
  requireData(await requester('/client/v1/user/public/login/idtoken', {
    method: 'POST',
    body: { action: { idToken: token, registerWay: way } },
  }))
```

危险组合是：**async 箭头函数 + 非简单参数**，包括默认值、解构、rest。

Hermes 已确认相关缺陷：[facebook/hermes #1761](https://github.com/facebook/hermes/issues/1761)，上游修复为 [68bfb3a](https://github.com/facebook/hermes/commit/68bfb3a48b31a19ac904ce6d3174ab2698ffc5e9)。本项目 Expo Babel preset 已有规避插件，但 Metro minifier 在其后运行，又把正常方法转换成了危险形态。

因此，仅规范源码写法或仅保留 Babel 规避插件，都不足以约束最终进入 Hermes 编译器的 JS。

### 4.2 最小编译对照

使用项目实际安装的 minifier 和 Hermes 编译器构造最小样例：

```js
globalThis.makeLogin = function (request) {
  return {
    async exchangeIdToken(idToken, registerWay = 'SMS_CODE') {
      return (await request({ idToken, registerWay })).success;
    },
  };
};
```

压缩后确实产生带默认参数的 async 箭头函数。字节码对照中，原方法具有初始化所需的暂停点，压缩后的函数缺失该暂停点，但仍存在 generator 的预启动调用，与上游缺陷机制及真机响应时序吻合。

### 4.3 当次环境

| 项目 | 版本 / 设置 |
|---|---|
| Expo | `57.0.24` |
| React Native | `0.86.3` |
| Hermes compiler | `250829098.0.17` |
| HBC | `98`，APK 与 PPK 一致 |
| react-native-update | `10.62.1` |
| Pushy CLI | `2.29.3` |
| Axios | `1.20.0` |

HBC 版本相同只能说明字节码格式兼容，不能证明不会触发编译器缺陷。

## 5. 对照验证结果

| 场景 | Metro minify | 结果 |
|---|---|---|
| 原生 APK 内置 bundle | `false` | 登录正常 |
| 同基线，仅改热更版号，默认 Pushy 构建 | 默认 `true` | 登录失败 |
| 加入边界日志的诊断 PPK | `true` | 复现错误，取得真实堆栈及正常响应证据 |
| 相同业务代码，显式关闭 minify 的 PPK | `false` | 用户在同一台手机上更新、结束进程并重开后确认登录成功 |

成功对照测试版本：

- Pushy version ID：`309378`。
- hash：`LR6bmKPoMh3iPj074DGGz`。
- 未绑定生产安装包，上传前后安装包绑定保持一致。
- 该对照包仍使用 Hermes base 编译，说明本次修复关键是 Metro minify 参数。正式脚本选择 `hermesBase=none`，是为了让构建脱离临时历史文件、缓存和远端查询依赖。

上述“登录成功”为此次用户实际反馈；正式发布流程仍要求完整验证一键、密码、验证码三种方式，不将一次成功扩大为全量功能已回归。

## 6. 已落地的正式改动

| 文件 | 改动 |
|---|---|
| [`scripts/build_ppk.cjs`](../scripts/build_ppk.cjs) | 正式本地构建入口；固定 Release、minify=false、Hermes -O；动态定位全局 CLI，无本机路径和临时基线依赖 |
| [`scripts/check-ota-async-arrows.cjs`](../scripts/check-ota-async-arrows.cjs) | 用 TypeScript AST 检查最终 Metro JS；危险语法及解析错误均中止构建 |
| [`scripts/build-ppk.test.cjs`](../scripts/build-ppk.test.cjs) | 覆盖危险语法、误报、参数限制、环境隔离及 HBC 输出校验 |
| [`package.json`](../package.json) | 新增 `build:ppk` 与 `build:ppk:test` |
| [`OTA热更新Pushy打包说明.md`](../OTA热更新Pushy打包说明.md) | 更新构建、上传、回归与故障处理流程 |
| [`OTA热更新说明.md`](../OTA热更新说明.md) | 更新 PPK 入口及业务门禁顺序 |
| [`scripts/BUILD_APK.md`](../scripts/BUILD_APK.md) | 补充 APK / PPK 参数对齐说明 |
| [项目 `pushy-rn-bundle` skill](../../.agents/skills/pushy-rn-bundle/SKILL.md) | 固定后续执行入口、危险语法检查及仅本地/上传授权边界 |

正式脚本的行为：

- 默认正式接口；测试接口也生成 Release bundle。
- 只从选定环境文件读取 `EXPO_PUBLIC_*`，清除 shell 残留同名前缀变量；不改写 `.env*.local`。
- 使用项目依赖及当前 npm 的全局安装目录定位工具，未新增依赖。
- 检查最终 JS 后才进行 Hermes 编译、source map 合成及打包。
- 每次创建独立工作目录，避免混入上一次构建的资源。
- 保留 PPK、匹配的 source map、构建参数、工具版本、Git 提交与校验和。
- 不自动修改业务版号、不提交代码、不上传、不绑定基线、不修改远端配置。

## 7. 后续使用方式

### 7.1 环境要求

- Node.js 22+。
- 项目依赖已安装。
- 全局 `react-native-update-cli` 已安装；本次验证版本为 `2.29.3`。
- 仅本地构建不要求 Pushy 登录，也不要求 Android APK 构建工具链。

脚本调用全局 CLI 的本地编译、打包接口，启动时检查接口是否存在；升级 CLI 后应重新验证，接口不兼容时直接停止，不回退到默认打包流程。

### 7.2 构建命令

在 `esports_app` 根目录执行：

```bash
# 正式接口
npm run build:ppk

# 测试接口
npm run build:ppk -- --env test
# 等价快捷入口
npm run build:ppk:test

# 查看帮助
npm run build:ppk -- --help
```

不使用默认 `pushy bundle --platform android` 替代项目入口。当前已验证的 CLI 2.29.3 未透传 minify 参数，也不能靠追加 `pushy bundle --minify false` 保证关闭压缩。

### 7.3 产物与单独检查

输出位置：

```text
.pushy/local-builds/android-<环境>-<时间>-<随机后缀>/
  metro.android.js
  payload/

.pushy/output/
  android-<环境>-<时间>-<随机后缀>.ppk
  android-<环境>-<时间>-<随机后缀>.ppk.map
  android-<环境>-<时间>-<随机后缀>.ppk.json
```

原始 Metro JS、source map、构建记录不打入 PPK。`.pushy/` 已在 Git 忽略范围内。

单独复查最终 JS：

```bash
node scripts/check-ota-async-arrows.cjs <Metro-JS文件>
```

检查失败时修正转译或压缩流程，重新完整构建，不跳过门禁。给 `response.success` 添加空值兜底只能改善报错信息，不能修复异步等待行为。

### 7.4 发版顺序

1. 确认本次只有 JS / RN 资源变更；原生变更另走新基线流程。
2. 发版准备时按规则手动递增 `RN_BUNDLE_VERSION`。
3. 使用正式脚本构建，确认危险语法 0 个，保留本次产物及构建记录。
4. 明确获得上传授权后，单独上传本次 PPK；source map 如需上传也须明确授权。
5. 在目标 Release 旧壳扫码更新，彻底结束进程、重开，验证三种登录方式。
6. 回归通过后绑定目标基线，再调整远端门禁 `pzdj_app_rn_update_config.version`。

页面变更生效不能替代登录回归。升级 Expo、Hermes、Metro/minifier 或 Pushy CLI 后，也需要重新执行上述验证。

## 8. 本地验证结果

| 验证项 | 结果 |
|---|---|
| `node --test scripts/build-ppk.test.cjs` | 7 项通过 |
| `npm run check` | 通过 |
| 新增三个脚本的 ESLint | 通过 |
| 未压缩完整 Metro JS | 316 个 async 箭头函数，危险语法 0 个，检查通过 |
| 此前压缩的完整 Metro JS | 检出 4 个危险函数，按预期失败退出 |
| `npm run build:ppk` 完整本地构建 | 成功生成 PPK、source map、构建记录 |
| 压缩包与校验和检查 | 205 个条目，HBC 98，包含资源，不含 map / 构建记录 / 原始 Metro JS，校验和一致 |
| `git diff --check` | 通过 |
| Skill 校验 | YAML、名称/描述、代码围栏及目标文件内容校验通过；系统 Python 校验器缺少 PyYAML，改用已有 JS YAML 解析器校验 |
| 全仓库 lint | 当前仍有 19 个错误、10 个警告；新增脚本无 lint 错误 |

正式本地构建产物约 13.6 MB，仅用于验证脚本完整性，没有重新上传或安装到手机验证。

## 9. 修改及授权边界

- 排障阶段经明确授权创建了不绑定生产基线的测试版本，并取得用户同机反馈；源码映射保留本地。
- 正式脚本迁移与本总结文档阶段仅做本地修改，未提交、未推送、未上传或调整远端配置。
- 原有 `RN_BUNDLE_VERSION` 从 1 改为 2 的本地变更保持原样，脚本迁移没有再次递增。
- 历史临时脚本和诊断材料保留供追溯；后续日常构建以 `scripts/build_ppk.cjs` 为入口。
