# Pushy 热更打包踩坑记录（2026-11-28）

## 问题：热更后登录报「验证码发送失败，请先配置 SSO client secret」

### 根因

直接跑 `pushy bundle --platform android` 打 ppk 时，**`EXPO_PUBLIC_*` 环境变量完全缺失**：

- `config/env/{production,development}.{android,ios,common}.env`（含 SSO client secret、API 域名、推送 key 等）只由 `scripts/build_ppk.cjs` 的 `buildEnvironment()` 注入**构建子进程**；
- `metro.config.js` 只做**校验和清理**（删掉不在白名单里的 `EXPO_PUBLIC_*`），**不注入任何值**；
- 所以裸 `pushy bundle` 出的 ppk 里 `env.ssoClientSecret` 为空 → `login.tsx` 里 `adapter` 为 null → 报「请先配置 SSO client secret」，同时 API 域名也是空的，App 全部接口请求异常。

### 解决

**ppk 唯一合法打包入口是 `npm run build:ppk`，禁止直接 `pushy bundle`：**

```powershell
npm run build:ppk -- --env prod     # 正式环境
npm run build:ppk -- --env test     # 测试环境
```

该脚本同时固定了三件裸命令做不到的事：

1. 注入 `EXPO_PUBLIC_*`（根因修复）；
2. 固定 `minify=false`——Expo 57 + Hermes 组合下，默认 minify 会把带默认参数的 async 对象方法改写成 async 箭头函数，命中 [Hermes #1761](https://github.com/facebook/hermes/issues/1761)，导致热更后登录报 `Cannot read property 'success' of undefined`；
3. 构建后做「危险 async 箭头函数」检查（`scripts/check-ota-async-arrows.cjs`），未通过则构建失败。

### 发布前核对清单

- 产物：`.pushy/output/<时间戳>.ppk` + 同名 `.ppk.map`（sourcemap）+ `.ppk.json`（构建记录）。
- **核对 `.ppk.json`**：`rnBundleVersion` = 本次改的版号；`environment` = 预期环境；`metroMinify` = `false`。
- 发布带 sourcemap：`pushy publish <ppk> --platform android --sourcemap <ppk>.map`。
- 改 `src/features/ota/rn-bundle-version.ts` 后确认文件未被其他改动还原（多机并行打包易踩）。
- 控制台绑定**本次**包 id，删除旧测试包避免分流；配置中心 `pzdj_app_rn_update_config.version` = 本地版号。

### 其他当日教训

- `RN_BUNDLE_VERSION` 提交消息与实际内容不一致（提交说升 10、实际 8→9），导致线上两个包内部版号都是 9。发版前务必 `cat` 一下版号文件再打包。
- 多机打包时，每台机器各自的 `.ppk.json` 是判定「哪个包是谁打的、什么环境、什么版号」的唯一可靠依据；Pushy 控制台的包名是手动改的，不可信。
