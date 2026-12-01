# Android 通用埋点

本期仅 Android 启用，iOS 和 Web 使用空实现。沿用 PC 的事件结构，通过独立请求发送至电竞网关，不经过业务 API 的签名、登录失效或实名拦截。

## 接入与环境隔离

- `src/core/tracking/tracker.android.ts` 注入 Android 设备及用户信息；`tracker-core.android.ts` 构造事件和发送请求。
- 埋点地址与 debug 开关只定义在 `config/env/development.android.env`、`production.android.env`，变量名为 `EXPO_PUBLIC_TRACK_BASE_URL_ANDROID` 和 `EXPO_PUBLIC_TRACK_DEBUG_ANDROID`。
- 平台加载器只允许 Android 读取这些变量；iOS 不声明、不读取它们。公共代码通过无平台后缀入口调用，由 Metro 选择平台文件。
- `tracker.ios.ts` 只引用空实现，`TrackingHost.ios.tsx` 不挂载监听。iOS 不引用 Android 上报实现、配置或设备读取逻辑。
- 缺失地址或 debug 为 `true` 时只打印事件，不发请求。正式及测试环境默认真实上报，地址按各自 Android 环境文件加载。
- RN 开发模式通过 `logger.debug` 输出 `tracking.event`，同时按环境配置上报；日志包含事件公共字段及基本类型属性，敏感字段由 logger 脱敏，复杂属性不写入日志。生产环境的 logger 会过滤 debug 级别日志。
- 开发模式下 `tracking.request.start` 表示即将发送，`tracking.request.response` 包含 HTTP 状态码，`tracking.request.failed` 表示请求失败；`tracking.request.skipped` 的 `reason` 标记配置或生命周期导致的跳过原因。

## 事件口径

| eventName | eventType | 时机 | 属性 |
| --- | --- | --- | --- |
| `page_view` | `pageView` | 隐私同意、启动会话恢复完成且导航就绪后，首次页面及路径变化 | `fromPath`，首次为空字符串 |
| `login_success` | `custom` | 统一登录流程完成，会话持久化并更新内存登录态后 | `registerWay`：`SMS_CODE`、`PASSWORD`、`ONE_CLICK_LOGIN` |
| `register_success` | `custom` | 登录成功且后端明确返回 `register === true` | `registerWay` |

页面地址取 Expo Router 的 pathname，不采集查询参数；连续相同路径只报告一次，离开后返回会再次报告。组件重渲染及应用单纯回前台不额外报告。启动恢复会话不会报告登录成功。首期未加入停留时长、列表曝光或其他业务事件。

```ts
import { tracker } from '@/core/tracking/tracker';

tracker.track('custom', 'login_success', { registerWay: 'SMS_CODE' });
```

事件类型与名称在 `types.ts` 中约束；新增事件时同步更新类型和事件表。业务参数中的 `pageUrl` 只覆盖顶层字段，`eventName` 以调用参数为准。

```json
{
  "pageUrl": "/login",
  "timestamp": 1760000000000,
  "eventType": "custom",
  "trackParams": { "eventName": "login_success", "registerWay": "SMS_CODE" }
}
```

## 请求和设备标识

POST 到环境埋点地址的 `/api/monitor/hit`，接受 HTTP 200 空响应，不解析业务包络。

| 请求头 | 来源 |
| --- | --- |
| `Content-Type` | `application/json` |
| `DJPlatform` | `dianjing-android` |
| `DJOs` | `Android` |
| `DJVersion` | 当前 Expo 配置版本 |
| `DJTimestamp` | 事件触发时的毫秒时间戳 |
| `DJId` | 触发时的登录用户 ID，匿名为空字符串 |
| `deviceId` | 原生 `Settings.Secure.ANDROID_ID`，优先复用已读取的 AndroidId |
| `Referer` | 复用业务请求的 `env.referer`，按当前环境配置 |
| `oaid` | 复用隐私授权后设备信息缓存，未就绪时省略，不阻塞上报；现有接口可能返回本地兜底标识 |
| `brand` / `model` | 现有 `expo-device` 的品牌、型号，缺失时空字符串 |

AndroidId 只在隐私同意后读取，成功后缓存在 RN 进程内，不使用其他标识兜底。读取失败、返回空值或等待超过 1 秒时，以空 `deviceId` 发送事件，后续事件重新尝试读取；迟到的成功结果也会缓存。身份、页面和属性在触发时固定。请求不携带业务 token，不自动重试，网络超时为 15 秒，异常内部处理。

## 验证

```sh
node node_modules/vitest/vitest.mjs run src/core/tracking src/features/auth/client-auth-flow.test.ts src/core/network/device-headers.test.ts
node --test scripts/platform-env.test.cjs
node scripts/verify-env-isolation.cjs
npm run check
npm run lint
```

隔离脚本检查 iOS 源码，并导出 test/prod 的 Android/iOS JS 与 source map。它主动注入异端环境变量，检查变量清理、Android 对应环境域名注入、iOS 产物无埋点域名/请求路径/Android 埋点模块。其他环境变量使用标记，产物仅用于隔离验证，不可作为发布包。输出目录与结果清单位于 `.pushy/`。

真机联调需在隐私同意后切页、登录并注册新账号，核对请求头及 payload；采集入库仍需结合网关与数据平台核验。单元测试和静态导出不代表已验证数据入库。
