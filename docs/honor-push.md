# 荣耀推送（融云 Push 2.0）

客户端配置源为 `config/push/honor/mcs-services.json`，随 Git 管理。其 App ID 为 `104601292`，包名为 `com.esportsapp.apps`，不包含 Client Secret。

## Drone 构建

现有 `.drone.yml` 调用 `scripts/build_apk.cjs`，脚本会清理 Android 工程并重新执行 Expo prebuild。无需额外的 Drone 密钥或文件复制步骤：

- `withRongCloudPush` 提供融云荣耀通道依赖 `cn.rongcloud.sdk.push:honor:5.34.2`、厂商 Maven 仓库及服务查询声明。
- `withHonorPush` 从仓库配置读取 App ID 并写入 `HONOR_APPID`，将配置复制到生成的 `android/app/mcs-services.json`。
- `withHonorPush` 添加荣耀 buildscript 仓库、固定版本 `com.hihonor.mcs:asplugin:2.0.1.301` 并在 app 应用插件，由插件注入荣耀服务配置。
- 荣耀插件要求声明 AGP 版本；`withHonorPush` 从已安装的 `@react-native/gradle-plugin/gradle/libs.versions.toml` 读取版本，补全 Expo 模板的无版本 AGP classpath，保持与 RN 默认版本一致。
- 若构建环境额外设置了 `HONOR_APPID`，其值必须与 JSON 相同，否则 prebuild 报错。包名不一致也会报错。
- `withRongCloudAndroidInit` 继续在用户同意隐私政策后、融云 IM 引擎创建前初始化 `RongPushPlugin`。

原生目录由 prebuild 生成，所有持久改动均在上述配置和插件中。此接入需要重新构建 APK。

## 控制台及真机验收

1. 荣耀平台开通推送服务，登记与 Drone APK 实际签名一致的证书指纹。
2. 融云对应环境的应用标识填写 `com.esportsapp.apps`，在荣耀推送通道配置 Client ID 和 Client Secret。Client Secret 只放控制台，勿写入客户端。按融云文档，保存后约 15 分钟生效。
3. 安装新 APK，在荣耀真机同意隐私政策、授予通知权限、登录并成功连接融云一次。
4. 接收方离线后发送普通私聊，确认系统通知到达；分别从后台和冷启动点击通知，检查目标会话跳转。强行停止应用与一般结束进程的系统行为不同，应分别记录。
5. 单独检查订单等自定义消息的推送开关及推送文案。

参考：[融云荣耀推送接入](https://docs.rongcloud.cn/android-imlib/push/integration/honor)。客户端生成成功不代表控制台配置及真机送达已通过。
