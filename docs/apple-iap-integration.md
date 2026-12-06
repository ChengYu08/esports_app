# Apple IAP 多 App 对接

后端契约对应 `feat/apple-iap-dual-environment-20261110` 的 `dcaa6b31b`。商品、购买意图和交易接口都要求在查询串传入 Apple 环境。

## 配置

在 `config/env/development.ios.env` 和 `config/env/production.ios.env` 分别配置：

- `EXPO_PUBLIC_IAP_APP_CODE_IOS`：后台登记的 App 编码，不能使用 Bundle ID 或 OAuth Client ID 猜测。缺少配置时充值保持不可用，不回退旧接口。
- `EXPO_PUBLIC_SSO_IOS_CLIENT_APP_ID`：用于 iOS 登录的 OAuth Client ID，默认沿用 `dianjing-ios`。变更时必须同步同文件中的客户端凭证，不能把它当成 IAP App 编码。

后台需将 OAuth Client ID 关联到同一个 IAP App，启用对应 Apple 环境并配置可售消耗型商品。服务端按登录会话校验 App 归属，沙箱新购还会校验平台账号在该 App 下的测试资格。

商品目录使用 `getAppTransactionIOS()` 返回的 StoreKit 环境。发起购买前再次核对该环境和购买意图的环境。安装凭据暂不可读时，用户可在充值页重试。历史交易按各自的 `environmentIOS` 或 JWS 中的环境补报，服务端对原始 JWS 验签。

## 交易处理

- 商品目录使用 `GET /client/v1/iap/apps/{appCode}/products?environment={environment}`。
- 创建意图使用 `POST /client/v1/iap/apps/{appCode}/purchase-intents?environment={environment}`，交易上报使用 `POST /client/v1/iap/apps/{appCode}/transactions?environment={environment}`。
- 查询状态使用 `GET /client/v1/iap/apps/{appCode}/transactions/{paymentId}?environment={environment}`。环境取值为 `PRODUCTION` 或 `SANDBOX`，支付 ID 和 Apple 交易号始终保留为字符串。
- 每次主动购买生成新 `clientRequestId`，同一次意图请求重试沿用原值。`appAccountToken` 原样传给 StoreKit。
- 发起 StoreKit 支付前核对意图的商品类型、商品号及发钻数量。发钻数量发生变化时更新展示，要求用户重新确认，不沿用旧档位直接付款。
- 购买锁持续到同一意图的原生回调到达或购买取消，不能因 `requestPurchase` 的 Promise 完成就释放。历史补单按各自状态处理，不覆盖新购买的等待或验单状态。
- 只有服务端返回身份匹配的 `DELIVERED` 才确认到账并调用 `finishTransaction`。结束原生交易失败不改变到账结果；回前台、查询及下次购买前重试清理，清理仍失败时暂停创建新购买意图。同一会话内不会因清理重试重复提示到账。
- `PENDING` 每隔 1.5 秒查询，最多 4 次。未登记支付 ID、查询失败或仍处理中时保留交易和服务端提示。交易环境未知时保留交易，等待后续重放。
- 充值页挂载、手动重试及应用回前台时重放未结束交易。账号切换或页面卸载后，停止处理旧会话的异步结果。
- 充值页读取 `/client/v1/iap/context` 展示余额和测试提示；已有订单的余额查询携带 `orderId`，由后端按订单快照选账本。

## 验证

本地回归测试覆盖正式和沙箱接口参数、安装凭据恢复后的重试、购买环境或档位数量变更、按原交易环境补单、到账后清理失败及重试、重复点击、连续购买及账号切换。平台配置测试检查 iOS 字段不进入 Android 环境。

真机联调需分别验证 App Store 正式购买和 TestFlight/Sandbox 购买，并检查连续购买、断网后补报、重启充值页补单、测试订单支付及退出测试身份后旧订单的余额。模拟测试通过不代表已完成 Apple 真机验收。
