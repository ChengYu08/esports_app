# iOS 模拟器构建：阿里人脸 SDK 平台补丁

## 问题

`modules/ali-face-verify/ios/Vendor/` 下的 10 个阿里云金融级实人认证 framework 是
**纯真机静态库**（fat 归档内含 fat 对象，Mach-O 平台标记 = iOS）。模拟器链接器严格
校验平台标记导致链接失败。阿里官方所有版本均不提供模拟器切片（安全产品定位，见
官方接入文档"请使用真机开发测试"）。自 2026-11-28 接入人脸 SDK 起，iOS 模拟器
构建一直处于损坏状态。

## 解决原理

arm64 对象的指令集与 arm64-simulator 完全相同，仅平台声明不同。脚本逐对象做
二进制改写：

1. `lipo -thin` 把 fat 归档拆成单架构归档
2. `ar x` 解出 .o 成员（成员本身还是 fat，再 lipo 拆一次）
3. 逐对象：
   - 删除 16 字节 `LC_VERSION_MIN_IPHONEOS`（同步修正 ncmds/sizeofcmds 与
     section/symtab/dysymtab 所有文件偏移字段 -16）
   - `LC_BUILD_VERSION` 的 platform 字段 2(iOS) 原地改写为 7(iOS-Simulator)
4. `ar qc` 重打包 + `ranlib` 重建符号索引 + `lipo -create` 合成回 fat

配套：`AliFaceVerifyModule.swift` 按 `targetEnvironment(simulator)` 出桩
（模拟器上人脸认证返回明确失败，其余功能不受影响）。

## 用法

```bash
# 模拟器构建前（每次 pod install 后 Vendor 被还原的话也需重跑）：
python3 scripts/ios-simulator-patch/fix-simulator-platform.py

# 真机构建前（更稳妥，真机用原始二进制）：
git restore modules/ali-face-verify/ios/Vendor/
```

幂等：重复执行安全。执行后 Vendor 二进制处于 git 修改状态（**不要提交**），
出真机包前 `git restore modules/ali-face-verify/ios/Vendor/` 还原。

## 其他工具

- `fix-face-sim-xcconfig.rb`：在 Pods 聚合 xcconfig 追加模拟器条件行
  （`OTHER_LDFLAGS[sdk=iphonesimulator*]`，剥离人脸 framework 并加
  `-Wl,-undefined,dynamic_lookup`）。**仅当选择"模拟器完全剥离人脸 SDK"方案时
  使用**；当前方案（平台改写 + 全量链接）不需要它。注意该文件会在每次
  `pod install` 后被重新生成，需要重跑脚本。

## 签名要求

构建不能带 `CODE_SIGNING_ALLOWED=NO`：
- 未签名会导致声网 `AgoraRtcKit` 被 dyld 拒载（启动即崩，报 Library not loaded）
- Keychain 写入失败（登录报 `KeyChainException: A required entitlement is not
  present`，即密码登录保存令牌失败）

## 排查备忘（历史上踩过的坑）

| 坑 | 原因 |
|---|---|
| `LC_BUILD_VERSION` 常量写成 0x33 | 真实值 0x32；写错则改写分支永远不命中 |
| 头部字段偏移 12/14、section 头 +80 | 正确：ncmds/sizeofcmds 在 16/20，segment 头 72 字节 |
| 成员只处理一层 | 归档/成员双层都是 fat，必须递归拆 |
| `pod install` 后 xcconfig 追加消失 | 聚合 xcconfig 在 post_install 之后落盘，需 `post_integrate` 钩子或独立脚本 |
| `-ld_classic` 绕过平台校验 | Xcode 27 已移除该选项 |
| 装机后启动崩 / Keychain 异常 | 构建带了 CODE_SIGNING_ALLOWED=NO，去掉重编即可 |
