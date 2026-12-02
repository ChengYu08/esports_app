Pod::Spec.new do |s|
  s.name           = 'CarrierAuth'
  s.version        = '1.0.0'
  s.summary        = 'Aliyun one-click phone authentication for Expo'
  s.description    = 'Native iOS bridge for Aliyun phone number authentication.'
  s.author         = '盼之电竞'
  s.homepage       = 'https://www.luanfengxuan.cn'
  s.platforms      = {
    :ios => '16.4',
    :tvos => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.vendored_frameworks = [
    'Vendor/ATAuthSDK.xcframework',
    'Vendor/YTXMonitor.xcframework',
    'Vendor/YTXOperators.xcframework',
  ]

  # ATAuthSDK 是静态库，framework 内嵌的 ATAuthSDK.bundle（默认 checkbox、弹窗关闭按钮等 icon）
  # 不会被 CocoaPods 自动拷进 app 包，必须显式声明为资源，否则授权页默认图片不显示
  # Resources/carrier_auth_top_bg.png 是 Figma 授权页顶部背景装饰图（白底 + 吉祥物角色）
  s.resources = [
    'Vendor/ATAuthSDK.xcframework/ios-arm64/ATAuthSDK.framework/ATAuthSDK.bundle',
    'Resources/*',
  ]
  s.frameworks = 'UIKit', 'Foundation', 'Security', 'SystemConfiguration'

  # 保留 Swift 与 Objective-C 混编配置
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'OTHER_LDFLAGS' => '-ObjC',
  }

  # 只编译模块自己的 Swift 文件，避免重复导出 Vendor 中的 SDK 头文件。
  s.source_files = '*.swift'
end
