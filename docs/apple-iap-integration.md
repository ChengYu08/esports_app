# Apple IAP 多 App 对接

后端契约对应 `feat/apple-iap-dual-environment-20261110`，核对提交 `dcaa6b31b`。新接口没有旧版单 App 路由。

## 配置

在 `config/env/development.ios.env` 和 `config/env/production.ios.env` 分别配置：

- `EXPO_PUBLIC_IAP_APP_CODE_IOS`：后台登记的 App 编码，不能使用 Bundle ID 或 OAuth Client ID 猜测。缺少配置时充值保持不可用，不回退旧接口。
- `EXPO_PUBLIC_SSO_IOS_CLIENT_APP_ID`：该 IAP App 关联的 OAuth Client ID，默认沿用 `dianjing-ios`。变更时必须同步同文件中的客户端凭证。

后台需将该 OAuth Client ID 关联到同一个 IAP App，启用 App、对应 Apple 环境和可售消耗型商品。沙箱购买需给平台账号配置该 App 的有效测试资格。上线前旧登录会话需要重新登录，才能让后端固化 App 归属。

业务 API 的 test/prod 配置与 Apple 的 SANDBOX/PRODUCTION 相互独立。商品和购买意图使用 `getAppTransactionIOS()` 返回的 Apple 环境；每笔重放交易从自己的 `environmentIOS` 或 JWS 环境提示确定路由，服务端仍独立验签。Xcode 本地 StoreKit 环境不接真实后端。

## 交易处理

- 商品目录：`GET /client/v1/iap/apps/{appCode}/products?environment=...`。
- 意图创建与交易上报：`POST /client/v1/iap/apps/{appCode}/purchase-intents?environment=...`、`POST /client/v1/iap/apps/{appCode}/transactions?environment=...`。
- 查询状态：`GET /client/v1/iap/apps/{appCode}/transactions/{paymentId}?environment=...`。支付 ID 和 Apple 交易号始终保留为字符串。
- 每次主动购买生成新 `clientRequestId`，同一次意图请求重试沿用原值。`appAccountToken` 原样传给 StoreKit。
- 只有服务端返回身份匹配的 `DELIVERED` 才调用 `finishTransaction`。`PENDING` 每隔 1.5 秒查询，最多 4 次；未登记支付 ID、查询失败或仍处理中时保留交易和服务端提示。
- 充值页挂载、手动重试及应用回前台时重放未结束交易。账号切换或页面卸载后，停止处理旧会话的异步结果。
- 充值页读取 `/client/v1/iap/context` 展示余额和测试提示；已有订单的余额查询携带 `orderId`，由后端按订单快照选账本。

## 验证

本地回归测试覆盖接口契约、交易环境路由、处理中和到账状态、查询失败、重复回调、连续购买及账号切换。平台配置测试检查 iOS 字段不进入 Android 环境。

真机联调需分别验证 App Store 正式购买和 TestFlight/Sandbox 购买，并检查连续购买、断网后补报、重启充值页补单、测试订单支付及退出测试身份后旧订单的余额。模拟测试通过不代表已完成 Apple 真机验收。
