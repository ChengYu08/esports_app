# 盼之电竞 App（esports_app）第三方 SDK 目录

> **文档用途**：供法务撰写 / 审核《隐私政策》及「第三方 SDK 清单」使用。  
> **盘点范围**：`esports_app` 工程依赖、本地原生模块（`modules/`）、Expo 配置插件（`plugins/`）及业务实际调用。  
> **盘点基准**：以当前代码仓库为准（`package.json`、原生 AAR/Framework、Android 合并权限）。  
> **重要声明**：下文「可能收集的信息」综合自各 SDK **现行公开隐私政策 / 开发者文档** 与工程集成情况；厂商政策可能变更，**对外披露前请法务以官方最新链接为准复核**。  
> **整理日期**：2026-11-18

---

## 1. 应用基本信息

| 项 | 内容 |
|---|---|
| 应用名称 | 盼之电竞 |
| 工程目录 | `esports_app` |
| Android 包名 | `com.esportsapp.apps` |
| iOS Bundle ID | `com.esportsapp.apps` |
| 技术栈 | Expo / React Native |
| 隐私同意门控 | 用户同意《隐私政策》前，MSA OAID SDK、热更新检查、网络恢复监听、应用升级检查等不会启动 |

---

## 2. 目录使用说明

1. **「是否实际使用」**：业务代码是否真正调用；已引入但未调用的库单独标注。  
2. **「涉及平台」**：`Android` / `iOS` / `双端`。部分 SDK 仅一端启用。  
3. **「收集信息」**：以厂商公开政策为主；工程侧未二次封装读取 IMEI 等字段，不代表 SDK 内部不会采集。  
4. **本应用业务代码未发现**：主动读取已安装 APP 列表、运行中进程列表、定位信息；未直接调用 `expo-device` 获取设备标识。

---

## 3. 第三方 SDK 总览表

| 序号 | SDK / 组件名称 | 所属机构 / 厂商 | 涉及平台 | 使用目的 | 是否实际使用 |
|---|---|---|---|---|---|
| 1 | 融云 IM SDK | 北京云中融信科技有限公司 | 双端 | 即时通讯、语聊房消息/信令 | 是 |
| 2 | 融云推送 SDK + 厂商推送通道 | 融云及小米/华为/OPPO/VIVO/荣耀等 | 主要为 Android（iOS 使用 APNs） | 离线消息推送 | 是 |
| 3 | 声网 Agora RTC SDK | 上海声网网络科技股份有限公司 | 双端 | 语聊房实时语音 | 是 |
| 4 | Pushy 热更新 SDK（`react-native-update`） | 武汉青罗科技有限公司 | **仅 Android** | 热更新（JS Bundle） | 是（Android Release） |
| 5 | 阿里云号码认证 SDK | 阿里云计算有限公司 | 双端 | 本机号码一键登录 | 是 |
| 6 | 运营商本机号认证 SDK（中移/联通/电信） | 中国移动 / 中国联通 / 中国电信 | 双端 | 号码认证（嵌于号码认证 SDK） | 是 |
| 7 | 支付宝 App 支付 SDK | 支付宝（中国）网络技术有限公司 | **仅 Android** | 星币充值支付 | 是 |
| 8 | 应用内购（StoreKit / Google Play Billing，经 `expo-iap`） | Apple / Google | 双端 | 虚拟商品（星币）内购 | 是 |
| 9 | Expo Audio / 媒体与文件相关组件 | Expo 及相关开源社区 | 双端 | 麦克风、相册、本地文件、剪贴板等系统能力封装 | 是 |
| 10 | MSA 移动智能终端补充设备标识体系统一调用 SDK（2.8.0） | 中国信息通信研究院泰尔终端实验室、移动安全工作委员会 | **仅 Android** | 隐私同意后读取 OAID | 是 |
| 10 | NetInfo 网络状态库 | React Native Community | 双端 | 网络连通状态监听 | 是 |
| 11 | 自研语聊房后台保活模块 | 本应用自研 | 双端 | 语聊房前台服务 / 后台音频保活 | 是 |
| 12 | 自研 APK 安装工具模块 | 本应用自研 | 仅 Android | 整包升级安装校验 | 是 |

---

## 4. 第三方 SDK 详细说明

### 4.1 融云 IM SDK

| 项 | 说明 |
|---|---|
| 产品名称 | 融云即时通讯 IM |
| 所属机构 | 北京云中融信科技有限公司 |
| 工程引用 | `@rongcloud/react-native-im-wrapper`（当前约 `^5.34.0`） |
| 原生依赖 | `cn.rongcloud.sdk:im_libcore` / `im_chatroom`（推送配套约 `5.34.2`） |
| 涉及平台 | Android、iOS |
| 使用目的 | 私信/会话消息、语聊房相关消息与信令 |
| 业务调用位置 | `src/features/message/`、`src/features/voice-room/voice-room-rongcloud.ts` 等 |
| 可能收集的个人信息类型 | 设备品牌、型号、操作系统版本；CPU、内存等设备性能信息；IP 地址；网络类型；应用包名、应用版本、SDK 版本；用户标识（如用户 ID）、AppKey/Token；时区、语言；消息内容及必要日志；iOS 设备推送标识（deviceToken）；运营商信息（MNO，视版本/配置而定） |
| 官方说明要点 | 融云公开文档称：自特定版本起 **不再收集 AndroidID**；自特定版本起 **不再获取 IDFV**（请以官网现行政策为准） |
| 隐私政策 / 说明链接 | https://docs.rongcloud.cn/guides/privacy |
| 主要相关系统权限 | 网络访问；通知权限；后台远程通知（iOS） |

---

### 4.2 融云推送及手机厂商推送 SDK

| 项 | 说明 |
|---|---|
| 产品名称 | 融云 Push 2.0 及厂商通道 |
| 所属机构 | 融云；以及小米、华为、OPPO、VIVO、荣耀等手机厂商 |
| 工程配置 | `plugins/withRongCloudPush.js` 等 |
| Android 原生依赖（版本约 5.34.2） | `cn.rongcloud.sdk.push:rong` / `xiaomi` / `huawei` / `oppo` / `vivo` / `honor` |
| iOS | APNs + 融云 `setDeviceToken` 相关集成 |
| 涉及平台 | Android 厂商通道；iOS APNs |
| 使用目的 | 应用关闭或处于后台时，仍能及时接收即时消息等推送 |
| 可能收集的个人信息类型 | 推送 Token / 注册标识；设备相关标识（以各厂商推送隐私政策为准）；基础设备与网络信息 |
| 权限注意 | 现有厂商通道（小米/华为/OPPO/vivo/荣耀）的合并 Manifest **不再声明 `READ_PHONE_STATE`（读取电话状态）权限**；后续新增厂商 SDK 需重新评估其权限声明。对外披露时建议写明「因厂商推送 SDK 声明」 |
| 各厂商隐私政策 | 请法务分别引用小米推送、华为推送、OPPO 推送、vivo 推送、荣耀推送现行隐私政策链接 |

---

### 4.3 声网 Agora RTC SDK

| 项 | 说明 |
|---|---|
| 产品名称 | 声网实时音视频 RTC SDK |
| 所属机构 | 上海声网网络科技股份有限公司 |
| 工程引用 | `react-native-agora`（当前 `4.6.4`） |
| 涉及平台 | Android、iOS |
| 使用目的 | 语聊房实时语音通话 |
| 业务调用位置 | `src/features/voice-room/voice-room-rtc.ts` 等 |
| 可能收集的个人信息类型 | 设备品牌、型号、操作系统版本；CPU、内存、电量、屏幕分辨率；IP 地址；网络类型；频道内用户标识（UID）；应用包名；**加速度等传感器信息（官方说明多为本地横竖屏适配，不上报，请复核现行政策）** |
| 本应用使用范围 | 以**音频**为主；Android 侧已通过配置 **屏蔽 CAMERA 权限**（避免因 SDK 依赖合并带入相机权限） |
| 隐私政策 / 说明链接 | https://www.shengwang.cn/SDK-privacy-policy/ |
| 主要相关系统权限 | 麦克风；网络；蓝牙（音频路由）；音频设置；前台服务（配合语聊保活） |

---

### 4.4 Pushy 热更新 SDK（`react-native-update`）

| 项 | 说明 |
|---|---|
| 产品名称 | Pushy（热更新） |
| 所属机构 | 武汉青罗科技有限公司 |
| 工程引用 | `react-native-update`（当前约 `^10.62.1`） |
| 涉及平台 | **仅 Android**（`package.json` 中 iOS 已 exclude 该库 autolinking） |
| 使用目的 | Android 端热更新，下发并应用 JS 资源包，用于缺陷修复与功能迭代 |
| 业务调用位置 | `src/features/ota/`（隐私同意后检查更新） |
| 协议声明可能涉及的信息 | 硬件型号、操作系统版本、**IMEI、MAC 地址**、设备识别码、IP 地址、Cookie / 匿名标识符；更新相关遥测、JS 错误信息（是否可关闭以产品配置为准） |
| 用户协议 / 说明链接 | https://pushy.reactnative.cn/agreement/ |
| 主要相关系统权限 | 网络访问；若配合整包升级，另见本应用升级安装相关权限 |

---

### 4.5 阿里云号码认证 SDK（一键登录）

| 项 | 说明 |
|---|---|
| 产品名称 | 阿里云号码认证（本机号码一键登录） |
| 所属机构 | 阿里云计算有限公司 |
| 工程模块 | 本地模块 `modules/pz-one-click` |
| Android 原生 | 本地 AAR：`auth_number_product-2.14.24-...`、`logger-2.2.2`、`main-2.2.3` |
| iOS 原生 | `ATAuthSDK.xcframework`、`YTXMonitor.xcframework`、`YTXOperators.xcframework` |
| 涉及平台 | Android、iOS |
| 使用目的 | 本机号码一键登录，降低验证码登录成本 |
| 业务调用位置 | `packages/sso-sdk` → 登录页 |
| 可能收集的个人信息类型 | IP 地址；设备制造商、型号；操作系统版本；SIM 状态；运营商类型；以及号码认证所需的其他网络/设备信息 |
| 隐私政策 / 说明链接 | https://terms.aliyun.com/legal-agreement/terms/suit_bu1_ali_cloud/suit_bu1_ali_cloud202112211045_86198.html |
| 主要相关系统权限 | 网络访问；Wi‑Fi / 网络状态；`CHANGE_NETWORK_STATE`（认证过程中可能切换蜂窝网络） |

---

### 4.6 运营商本机号认证 SDK

| 项 | 说明 |
|---|---|
| 产品名称 | 中国移动 / 中国联通 / 中国电信 本机号码认证能力 |
| 所属机构 | 中国移动、中国联通、中国电信（或其认证服务主体） |
| 集成方式 | 随阿里云号码认证 SDK / 运营商 SDK 内嵌引入（非业务单独集成） |
| 涉及平台 | Android、iOS |
| 使用目的 | 确认本机号码，完成一键登录取号 |
| 可能收集的个人信息类型 | 本机手机号码；网络地址与网络类型；设备类型 / 终端信息等（以各运营商认证服务隐私政策为准） |
| 披露建议 | 在第三方清单中**单独列出三大运营商认证 SDK**，并分别附官方隐私政策链接 |

---

### 4.7 支付宝 App 支付 SDK

| 项 | 说明 |
|---|---|
| 产品名称 | 支付宝 App 支付客户端 SDK |
| 所属机构 | 支付宝（中国）网络技术有限公司 |
| 工程模块 | 本地模块 `modules/alipay-payment`（平台限定 Android） |
| 原生依赖 | `com.alipay.sdk:alipaysdk-android:15.8.42` |
| 涉及平台 | **仅 Android** |
| 使用目的 | Android 端星币充值等支付 |
| 业务调用位置 | `src/features/mine/screens/StarRechargeAndroidScreen.tsx` |
| 官方披露常见字段 | **Android ID、OAID、AAID、SSID、BSSID**；设备品牌、型号、操作系统版本、系统设置信息；IP 地址；网络类型；运营商信息；Wi‑Fi 状态 / 参数 / 列表；传感器列表等 |
| 使用目的（厂商侧） | 支付安全、反洗钱 / 反欺诈、链路优化等（以支付宝官方说明为准） |
| 说明文档链接 | https://opendocs.alipay.com/open/54/01g6qm |
| 主要相关系统权限 | 网络访问；网络状态；Wi‑Fi 状态 |

---

### 4.8 应用内购（expo-iap / 应用商店）

| 项 | 说明 |
|---|---|
| 产品名称 | Apple StoreKit / Google Play Billing（经 `expo-iap` 封装） |
| 所属机构 | Apple Inc. / Google LLC |
| 工程引用 | `expo-iap` |
| 涉及平台 | iOS、Android |
| 使用目的 | 星币等虚拟商品内购 |
| 可能收集的个人信息类型 | 与商店账号、交易订单、收据校验相关的信息（通常**不包含** IMEI 等硬件强标识，以商店政策为准） |
| 主要相关权限 / 能力 | Android：`com.android.vending.BILLING`；iOS：StoreKit |

---

### 4.9 系统能力封装类组件（建议在隐私政策「权限与功能」章节说明）

下列组件多为开源能力封装，**一般不构成独立商业 SDK 运营方**，但会触发系统权限或接触本地数据，建议在隐私政策正文中按功能披露；如监管或应用商店要求「SDK 清单」穷尽，可按下表列入「开源组件 / 系统能力库」。

| 组件 | 来源 | 用途 | 可能涉及的信息 / 权限 | 业务实际行为 |
|---|---|---|---|---|
| `expo-audio` | Expo | 录音权限申请、音频播放 | 麦克风音频；`RECORD_AUDIO` | 语聊房使用 |
| `expo-media-library` | Expo | 访问相册 | 用户相册中的图片等媒体文件 | 选图上传、保存图片等 |
| `expo-file-system` | Expo | 本地文件读写 | 本地缓存路径、上传临时文件、APK 文件等 | OSS 上传、升级、缓存等 |
| `expo-document-picker` | Expo | 系统文件选择器 | 用户主动选择的文件（如音频） | 陪玩材料上传 |
| `expo-clipboard` | Expo | 剪贴板 | 剪贴板内容 | **当前仅写入**订单号/案号等，**未读取**剪贴板 |
| `expo-secure-store` | Expo | 安全存储 | 登录 Token 等；依赖可能声明生物识别相关权限 | 本地安全存储 |
| `@react-native-async-storage/async-storage` | RN Community | 本地键值存储 | 应用内偏好、搜索历史等 | 有使用 |
| `@react-native-community/netinfo` | RN Community | 网络状态 | 是否联网、网络类型等 | 隐私同意后启用 |
| `react-native-webview` | RN Community | 内嵌网页 | 打开协议页等；页面自身 Cookie | 有使用 |
| `expo-web-browser` | Expo | 系统浏览器 / Custom Tabs | 打开外部链接 | 有使用 |
| `react-native-view-shot` | 社区开源 | 视图截图 | 界面像素生成图片 | 如保存收款码 |
| `expo-intent-launcher` | Expo | 跳转系统设置页 | 引导开启「安装未知应用」等 | Android 升级 |
| `expo-store-review` | Expo | 应用商店评价 | 跳转商店评价（Android 已 exclude autolink） | 主要为 iOS |

---

### 4.10 本应用自研原生模块（非第三方，供对照）

| 模块 | 路径 | 平台 | 用途 | 是否采集设备标识 |
|---|---|---|---|---|
| `voice-room-background` | `modules/voice-room-background` | 双端 | 语聊房前台服务与通知保活 | 否（本地服务状态） |
| `expo-app-toolkit` | `modules/expo-app-toolkit` | Android | 是否可请求安装未知应用、文件 MD5 校验 | 否 |
| `pz-one-click` | `modules/pz-one-click` | 双端 | 封装阿里云一键登录（采集见 4.5 / 4.6） | 经第三方 SDK |
| `alipay-payment` | `modules/alipay-payment` | Android | 封装支付宝支付（采集见 4.7） | 经第三方 SDK |
| `expo-app-toolkit`（MSA OAID） | `modules/expo-app-toolkit` | Android | 隐私同意后初始化 MSA SDK 并提供 OAID 获取能力 | OAID 及 SDK 为此读取的设备品牌/型号、运营商名称和应用包名信息 |

---

## 5. 已引入但业务未使用 / 弱相关说明

| 组件 | 说明 | 披露建议 |
|---|---|---|
| `expo-device` | 已在 `package.json` 依赖中，**业务代码未 import / 未调用** | 可不列入第三方 SDK 清单；或注明「已引入未启用」 |
| 定位相关 SDK | 未发现 | 无需披露定位 SDK |
| 读取已安装应用列表 SDK | 未发现 `QUERY_ALL_PACKAGES` 等业务用途 | 协议中不宜写「收集已安装 APP 信息」，除非后续新增 |
| 相机 | Android 已 `blockedPermissions: CAMERA`；iOS `Info.plist` 仍有相机用途说明，但业务盘点以相册选图为主 | 建议产品 / 法务确认 iOS 文案是否删除或保留 |

---

## 6. 与隐私政策条文的对应建议（设备信息相关）

以下条文可供法务改写，**非最终对外文本**：

1. **设备信息**：为保障即时通讯、语聊房、消息推送、热更新、本机号登录及支付安全，我们及合作方可能收集设备品牌、型号、操作系统版本、网络类型、IP 地址、运营商信息、应用版本、推送设备标识等；其中支付宝 SDK 可能收集 Android ID、OAID 等，Pushy 热更新协议可能涉及 IMEI、MAC 等字段，具体以各 SDK 公示为准。  
2. **存储 / 相册**：用于头像与图片上传、证据材料选择、本地缓存及 Android 应用升级安装等，在取得授权后访问相册或本地文件。  
3. **传感器**：语聊房场景下，声网 SDK 可能在本地使用加速度等传感器以适配设备状态。  
4. **剪贴板**：当前版本在用户主动复制时向剪贴板**写入**订单号等信息；**不读取**剪贴板内容。  
5. **麦克风**：语聊房语音交流需要麦克风权限，采集语音内容用于实时通话。  
6. **推送与自启动**：为确保及时接收消息，可能使用推送、前台服务及系统允许范围内的唤醒能力（以实际实现与商店合规要求为准）。

---

## 7. 第三方 SDK 清单（可直接粘贴进隐私政策的简表）

| SDK 名称 | 第三方主体 | 使用目的 | 收集个人信息类型（摘要） | 隐私政策链接 |
|---|---|---|---|---|
| 融云 IM SDK | 北京云中融信科技有限公司 | 即时通讯、语聊房消息 | 设备信息、网络信息、用户标识、消息内容、推送标识等 | https://docs.rongcloud.cn/guides/privacy |
| 融云推送及厂商推送 SDK | 融云及小米/华为/OPPO/VIVO/荣耀等 | 离线消息推送 | 推送 Token、设备相关标识等 | 各厂商推送隐私政策 |
| 声网 Agora RTC SDK | 上海声网网络科技股份有限公司 | 语聊房实时语音 | 设备信息、网络信息、频道标识；传感器（本地适配） | https://www.shengwang.cn/SDK-privacy-policy/ |
| Pushy 热更新 SDK | 武汉青罗科技有限公司 | Android 热更新 | 设备型号与系统、IMEI/MAC/设备识别码（以其协议为准）、IP、更新日志等 | https://pushy.reactnative.cn/agreement/ |
| 阿里云号码认证 SDK | 阿里云计算有限公司 | 本机号一键登录 | IP、设备型号与系统、SIM/运营商信息等 | https://terms.aliyun.com/legal-agreement/terms/suit_bu1_ali_cloud/suit_bu1_ali_cloud202112211045_86198.html |
| 运营商号码认证 SDK | 中国移动 / 中国联通 / 中国电信 | 本机号取号认证 | 本机号码、网络与终端信息等 | 各运营商认证服务隐私政策 |
| 支付宝 App 支付 SDK | 支付宝（中国）网络技术有限公司 | Android 支付 | Android ID、OAID、设备信息、网络与 Wi‑Fi 信息等 | https://opendocs.alipay.com/open/54/01g6qm （及支付宝隐私政策） |
| MSA 移动智能终端补充设备标识体系统一调用 SDK | 中国信息通信研究院泰尔终端实验室、移动安全工作委员会 | 隐私同意后读取 OAID | OAID；设备品牌、型号、运营商名称及应用包名/签名信息（依调用能力而定） | https://www.msa-alliance.cn/col.jsp?id=122 |
| 应用商店内购服务 | Apple / Google | 虚拟商品支付 | 交易与商店账户相关信息 | Apple / Google 隐私政策 |

---

## 8. 法务复核清单（建议）

- [ ] 核验各官方隐私政策链接是否仍有效，字段是否与现行版本一致  
- [ ] 确认现有厂商推送（小米/华为/OPPO/vivo/荣耀）权限声明一致；魅族通道已移除，若后续恢复需重新评估 `READ_PHONE_STATE` 与隐私披露  
- [ ] 确认 Pushy「IMEI / MAC」表述是否需按「SDK 可能收集」而非「我们主动收集」措辞  
- [ ] 确认剪贴板仅写入、不读取的表述与产品规划一致  
- [ ] 确认 iOS 相机用途说明是否与真实功能一致  
- [ ] 确认一键登录、支付、融云连接等是否均发生在用户同意隐私政策之后  
- [ ] 如需上架应用商店「SDK 检测」报告，将本目录与加固 / 检测报告交叉比对后更新版本号与采集字段  

---

## 9. 版本与变更记录

| 日期 | 变更说明 | 维护人 |
|---|---|---|
| 2026-11-05 | 初稿：基于 `esports_app` 代码与原生依赖盘点生成 | 研发协助整理（供法务审核） |
| 2026-11-10 | 移除融云魅族推送通道（`cn.rongcloud.sdk.push:meizu`），消除 `READ_PHONE_STATE` 权限声明；魅族设备回落 RongPush 兜底通道 | 研发协助整理（供法务审核） |

---

*本文档仅描述技术集成事实与公开资料摘要，不构成法律意见。最终对外《隐私政策》文本以法务审核版本为准。*
