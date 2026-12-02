# Carrier Auth

基于阿里云号码认证 SDK 的本地 Expo 模块，供 `packages/sso-sdk` 的一键登录 provider 使用。

## 对外契约

原生桥接名为 `CarrierAuth`，双端统一提供：

- `checkLoginAvailableAsync(tokens, authSDKKey)`：检查当前运营商环境。
- `authorizeAsync(tokens, authSDKKey)`：展示授权页，成功返回 `{ spToken, phone? }`。
- `cancelAsync()`：关闭授权页并结束当前请求。
- `onStateChange`：通知检查、可用、授权、取消和不可用状态。

Web 返回环境不可用，授权时给出不支持提示。Expo Go 缺少模块时返回 `null`，由 provider 展示其它登录方式。

`USER_SWITCHED` 表示切换验证码或密码登录，`USER_EXITED` 表示离开登录页。其它认证错误继续抛给调用方。并发调用同一进程的 provider 共用一次原生授权；原生层拒绝其它同时进行的 SDK 操作，避免覆盖单例监听器。

## 内部结构

| 职责 | 实现 |
| --- | --- |
| Expo 方法与事件注册 | `CarrierAuthModule` |
| SDK 初始化、环境检查、授权和取消 | `CarrierAuthController` |
| 请求只结算一次、取消后忽略迟到回调 | `CarrierAuthSession` |
| SDK 返回码与取消原因 | `CarrierAuthResponse` |
| 授权页控件、布局与入口 | `CarrierAuthPage` |
| 协议文字、链接与确认弹窗 | Android `CarrierAuthPrivacyDialog` / iOS `CarrierAuthPrivacy` |
| 背景合成、勾选框、箭头与字体 | Android `CarrierAuthDrawables` / iOS `CarrierAuthImages` |
| 协议地址、超时及设计色板 | `CarrierAuthConfiguration` |
| Android 授权页 Activity 跟踪及释放 | `CarrierAuthActivityTracker` |

SDK 文件放在 Android `libs/` 和 iOS `Vendor/`。页面图片及号码字体保持原始内容，统一使用 `carrier_auth_` 资源名。iOS podspec 只编译根目录 Swift 文件，避免重复暴露 Vendor SDK 头文件。

Android 本地 AAR 由 `withCarrierAuthLibs` 在 prebuild 时配置仓库；Expo 从 `expo-module.config.json` 自动链接双端模块。修改桥接名、原生源文件或资源后必须重新构建原生安装包，不能只发布 JS 热更新。

## 验证

```sh
npx vitest run src/features/auth/native-quick-login.test.ts src/features/auth/carrier-auth-web.test.ts
node --test scripts/carrier-auth-plugin.test.cjs
npx tsc --noEmit
npm run lint
```

iOS 返回码测试可直接运行实际 Swift 实现，无需连接运营商：

```sh
swiftc -module-cache-path /tmp/carrier-auth-swift-cache \
  modules/carrier-auth/ios/CarrierAuthResponse.swift \
  modules/carrier-auth/tests/CarrierAuthResponseTests.swift \
  -o /tmp/carrier-auth-response-tests
/tmp/carrier-auth-response-tests
```

双端真机需要覆盖：蜂窝网络可用与不可用、成功登录、返回、跳过、切换登录方式、协议链接、不同意、同意后继续、取消后重进。iOS 交互码和未知中间回调不能提前关闭授权页；Android 退出后必须释放 Activity 监听和弹窗。
