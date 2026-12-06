# 熊猫电竞上架合规审计报告

审计日期：2026-11-26  
审计范围：iOS App Store、Google Play、Expo/React Native 发布配置、UGC、内购、账号与隐私  
结论：**BLOCKED / 暂不可提交**

> Rule pack. v2.5.2. Its 115 dated sources were verified between 2026-07-13 and 2026-11-25 (newest 1 days ago). The checks run against this dated snapshot, not the live guideline pages.
>
> Rule pack. 2 of 115 dated sources were last verified more than 60 days ago, so their rules may have changed since.

本报告已人工复核自动扫描结果。自动扫描原始结果为 `critical=7 high=17 medium=5`，其中多项是依赖、测试文件或生成文件造成的误报；下表只保留已验证问题与仍需提交团队举证的事项。

## 一、已验证问题

| ID                                         | 平台 / 指南                                          | 严重度                 | 结论与具体修复                                                                                                                                                                                                                                   | 文件或设置                                                                                                                                                              |
| ------------------------------------------ | ---------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| APPLE-MANIFEST-BAD-PURPOSE                 | Apple Privacy Manifest / 5.1.1                       | **Critical，发布阻断** | 阿里人脸 SDK 的 5 份隐私清单包含空数据类型、空用途或非法用途 `Protect Device Security`。优先升级供应商 SDK；无法升级时必须依据 SDK 实际采集行为填写 Apple 允许的枚举值，不能猜测用途。修复后逐文件运行隐私清单校验并验证归档产物。               | `modules/ali-face-verify/ios/Vendor/{BioAuthEngine,DTFUtility,faceguard,DTFIdentityManager,APPSecuritySDK}.framework/PrivacyInfo.xcprivacy`                             |
| PRIVACY-CONSENT-IOS-PUSH                   | Apple 5.1.1(ii)、5.1.2(i)；Google User Data          | **High，发布阻断**     | iOS 在应用启动时立即请求通知权限，并把 APNs token 交给融云；此时应用内隐私同意尚未完成。改为用户同意隐私政策后再请求通知权限、注册 APNs 和初始化/传递第三方 SDK token，并核对中国区隐私合规。Android 已有延迟初始化，可作为行为基准。            | `ios/app/AppDelegate.swift:32`、`src/features/privacy/components/PrivacyConsentGate.tsx`                                                                                |
| GOOGLE-PHOTO-VIDEO-PERMISSIONS-DECLARATION | Google Photo and Video Permissions                   | **High，发布阻断**     | 主清单携带 `READ_MEDIA_IMAGES` 和 `READ_MEDIA_VIDEO`，当前功能包含头像/聊天图片等选择场景。若并非持续访问图库的核心功能，改用系统 Photo Picker 并移除宽权限；否则必须在 Play Console 提交声明并证明 picker 不足以支持核心功能。                  | `android/app/src/main/AndroidManifest.xml:9`、`app.json:69`、`src/shared/media-picker/MediaPickerScreen.tsx`                                                            |
| GOOGLE-APK-SELF-UPDATE                     | Google Device and Network Abuse / Permissions        | **High，发布阻断**     | Play 构建包含 `REQUEST_INSTALL_PACKAGES`、下载 APK 和调起安装器的自更新链路。Google Play 版应通过构建变体移除权限、升级入口和安装代码，只保留商店更新；国内渠道包可单独保留并说明来源。                                                          | `app.json:13`、`android/app/src/main/AndroidManifest.xml:13`、`src/features/app-upgrade/apk-installer.ts:254`                                                           |
| ANDROID-OVERLAY-TAPJACKING                 | Google Permissions and APIs                          | **High，发布阻断**     | `SYSTEM_ALERT_WINDOW` 出现在主清单，而业务代码未发现相应核心用途。它通常只应存在于 React Native 调试清单；从 release 合并清单移除，并用 `processReleaseMainManifest` 产物复核。                                                                  | `android/app/src/main/AndroidManifest.xml:14`                                                                                                                           |
| ANDROID-INSECURE-BACKUP                    | Google User Data / Device and Network Abuse          | **High**               | `allowBackup=true` 且没有 `dataExtractionRules`/`fullBackupContent` 排除业务缓存与个人数据。关闭备份，或显式排除账号、聊天、黑名单、草稿和业务数据库。令牌已使用 SecureStore，但其他个人数据仍在 AsyncStorage。                                  | `android/app/src/main/AndroidManifest.xml:29`、`src/core/storage/storage.ts`                                                                                            |
| GOOGLE-ACCOUNT-DELETION-WEB                | Google User Data / Account deletion                  | **High，发布阻断**     | App 内注销流程存在且入口清晰，但 Google 还要求一个无需重新安装 App 即可发起删除的外部网页，并在 Play Console Data Safety 中填写 URL。仓库和可审计元数据中未找到该资源。                                                                          | Play Console Data Safety、官网删除页面；App 内实现位于 `src/features/mine/screens/AccountCancellationScreen.tsx`                                                        |
| UGC-MODERATION-EVIDENCE                    | Apple 1.2；Google UGC                                | **High，发布阻断**     | 已实现视频/评论举报、拉黑、发布后待审核和客服入口；但远端《社区公约》内容无法离线核验，代码也不能证明发布前过滤、举报及时处理、违规内容删除/封禁与运营处置记录。提交前必须验证协议明确禁止不良内容，并准备审核后台、处置时限、联系人和演示证据。 | `src/features/circle/screens/CirclePublishScreen.tsx:415`、`src/features/mine/screens/ReportScreen.tsx`、`src/features/circle/components/CircleVideoCard.tsx`、运营后台 |
| PRIVACY-LABELS-UNATTESTED                  | Apple 5.1.1；Google Data Safety                      | **High，发布阻断**     | 未提供 Apple 隐私标签或 Google Data Safety 导出，无法确认其与融云、声网、阿里人脸/一键登录、厂商推送、IAP、媒体库、实名信息及订单数据的真实网络行为一致。必须以 release 包抓包和 SDK 清单逐项核对。                                              | App Store Connect、Play Console、隐私政策、第三方 SDK 清单                                                                                                              |
| APPLE-EXPORT-COMPLIANCE-MISSING            | Apple Export Compliance                              | **High**               | `ITSAppUsesNonExemptEncryption` 未配置。依据实际加密用途填写 `ios.config.usesNonExemptEncryption` 或对应 Info.plist 值，并保留法国等地区所需的额外申报证据。                                                                                     | `app.json:89` / App Store Connect                                                                                                                                       |
| RN-OTA-UNDECLARED                          | Apple 2.5.2 / 3.3.2；Google Device and Network Abuse | **High**               | Android release 使用 Pushy 下发 JS bundle。审核备注必须披露机制，并用发布流程保证 OTA 只修复已审核功能，不改变应用目的、支付、权限或新增主要能力；Play 包还应移除测试 scheme。                                                                   | `src/features/ota/PushyUpdateHost.tsx`、`src/features/ota/pushy-client.ts`、`plugins/withPushyDeepLink.js`、审核备注                                                    |
| QUALITY-GATE-FAILED                        | Apple 2.1；Google minimum functionality              | **High，发布阻断**     | `npx expo lint` 失败：19 errors、26 warnings。`expo-doctor` 21 项中 3 项失败，并报告 11 个 Expo SDK 57 补丁版本不匹配。修复 lint 后用 release 构建做真机冒烟；依赖使用 `npx expo install --fix` 评估升级。                                       | 多个 `src/features/**` 文件、`package.json`、Metro 配置                                                                                                                 |
| METADATA-AND-REVIEW-ACCESS                 | Apple 2.1/2.3；Google Store Listing                  | **High，发布阻断**     | 仓库没有商店元数据，也没有 `.app-review-readiness.json`。公开查询配置中的 App Store ID 返回 0 条结果，`asc` 又未登录，无法核验支持 URL、截图、描述、关键词、审核账号、IAP 可达性与版本一致性。                                                   | App Store Connect、Play Console、`.app-review-readiness.json`                                                                                                           |
| VERIFIED-DEEP-LINKS                        | Apple/Google security best practice                  | Medium                 | 存在多个自定义 scheme，但未发现 Associated Domains / App Links 验证。对外可触发的业务链接应改为 Universal Links/App Links，并把 scheme 输入视为不可信数据；Pushy 测试 scheme 不应进入商店包。                                                    | `ios/app/Info.plist`、`android/app/src/main/AndroidManifest.xml:40`、站点关联文件                                                                                       |
| ACCESSIBILITY-NATIVE-LOGIN                 | Apple Design / Accessibility                         | Medium                 | 一键登录原生页存在 13 项可访问性告警：静态颜色、未适配 Dynamic Type、缺少 VoiceOver 属性。至少完成 VoiceOver、字体放大、对比度和按钮触达测试。                                                                                                   | `modules/carrier-auth/ios/CarrierAuthModule.swift`                                                                                                                      |
| AGE-RATING-AND-SOCIAL                      | Apple 2.3.6 / 2026 age rating；Google IARC           | Medium                 | 应用包含公开 UGC、私信、语聊、交易与实名能力。提交前完成 Apple 社交媒体能力/年龄分级问题和 Google IARC，并与青少年模式实际能力一致。                                                                                                             | App Store Connect、Play Console、`src/features/mine/screens/TeenModeScreen.tsx`                                                                                         |

## 二、人工就绪检查

以下项目不能从代码证明。由于缺少 `.app-review-readiness.json`，当前全部按未完成处理：

| 检查项               | 状态        | 提交前证据                                                                    |
| -------------------- | ----------- | ----------------------------------------------------------------------------- |
| Demo 账号            | TODO / 阻断 | 无 2FA 阻塞、覆盖普通用户/大神或俱乐部等必要角色，至少在审核窗口持续有效      |
| 生产后端             | TODO / 阻断 | 登录、订单、IM、语聊、实名、人脸、IAP 服务在审核地区可用                      |
| 审核备注             | TODO / 阻断 | 功能路径、测试账号、UGC 举报/拉黑、注销、权限、IAP、Pushy OTA、第三方服务说明 |
| 截图与描述           | TODO / 阻断 | 来自当前 release 构建，展示真实功能，无其他平台措辞、价格或未来功能承诺       |
| 注销真机闭环         | TODO / 阻断 | 15 天处理承诺、会话吊销、UGC/个人数据删除或合法保留、完成通知均有证据         |
| 隐私标签/Data Safety | TODO / 阻断 | 与 release 包实际流量及所有 SDK 完全一致                                      |
| IAP 审核可达         | TODO / 阻断 | 首个消耗型商品随版本提交，商品可见、价格一致、购买和补单成功                  |
| Google 删除网页      | TODO / 阻断 | 外部 URL 可直接发起删除，页面引用应用/开发者名称，并填入 Play Console         |
| UGC 运营处置         | TODO / 阻断 | 过滤规则、举报工单、及时响应、删除内容、封禁用户、公开联系方式均可演示        |

## 三、已排除的自动扫描误报

- `APPLE-2.1-STAGING-BACKEND`：命中测试脚本和文档；生产环境由 `scripts/platform-env.cjs` 隔离注入，环境隔离验证通过。
- `APPLE-5.1.1-NO-ACCOUNT-DELETION`：误报。App 内存在“账号安全 -> 注销账户 -> 协议 -> 短信验证 -> 冷静期”完整链路。
- `BOTH-SECURE-STORAGE`：误报。认证会话通过 `expo-secure-store` 保存；UserDefaults 仅保存推送点击路由信息。
- `APPLE-RESTORE-PURCHASES-MISSING`：误报。当前星钻商品以 `isConsumable: true` 完成交易，恢复购买要求不适用于消耗型商品；仍需验证未完成交易重放。
- `GOOGLE-PAYMENTS-DONATION-LINK`：误报，只命中依赖锁文件，无捐赠入口。
- `ANDROID-R8-OPTIMIZATION-MISSING`：误报。`android.enableMinifyInReleaseBuilds=true` 且资源压缩已开启。
- `BOTH-PLACEHOLDER`、`WEB-LOCAL-STORAGE`、`WEB-TRACKING-TECHNOLOGIES`：分别命中测试代码、第三方 iOS 头文件和依赖锁文件，不构成已验证的运行时问题。

## 四、通过项

- TypeScript 类型检查通过。
- Android `targetSdk=36`、`compileSdk=36`，满足当前项目目标 API 配置。
- iOS 数字商品使用 StoreKit/`expo-iap`，Android 当前入口阻止进入该充值页。
- 认证令牌使用 Keychain/Keystore 封装的 `expo-secure-store`。
- 账号注销、视频/评论举报、用户拉黑、发布后审核均已有应用内入口。

## 五、修复顺序

1. 更换或修复阿里人脸 SDK 的 5 份无效隐私清单，并验证 archive。
2. 修正 iOS 隐私同意前的通知/融云初始化时序，完成全量 SDK 数据流审计。
3. 为 Google Play 构建移除 APK 自更新、悬浮窗和非必要媒体宽权限；配置备份规则。
4. 补齐 Google 外部账号删除页、UGC 运营证据、隐私标签/Data Safety 和商店元数据。
5. 修复 19 个 lint error、Expo 依赖不匹配并完成 release 真机回归。
6. 补齐审核账号、截图、IAP 商品与审核备注，填写 `.app-review-readiness.json` 并启用 `enforce` 后重跑 gate。

最终判定：**BLOCKED。Critical 与 High 项清零、人工就绪检查全部有证据前，不应上传 App Store Connect 或 Play Console。**
