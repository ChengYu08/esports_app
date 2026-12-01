# 模拟器安装开关：Vendor 下的人脸 SDK 是纯真机二进制（无模拟器切片），
# 模拟器构建链接必然失败。模拟器开发机执行 `ALI_FACE_SIM=1 pod install` 时不链接 SDK，
# Swift 侧通过 ALI_FACE_SIM_SKIP_SDK 编译条件走降级实现；
# 真机 / 打包流程正常 pod install 即可，Podfile.lock 不受该开关影响
face_sim_skip = ENV['ALI_FACE_SIM'] == '1'

pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'OTHER_LDFLAGS' => '-ObjC' }
if face_sim_skip
  pod_target_xcconfig['SWIFT_ACTIVE_COMPILATION_CONDITIONS'] = 'ALI_FACE_SIM_SKIP_SDK'
end

Pod::Spec.new do |s|
  s.name = 'AliFaceVerify'
  s.version = '2.3.54'
  s.summary = '阿里云实人认证 Expo 模块'
  s.description = '阿里云金融级实人认证 iOS 接入'
  s.homepage = 'https://www.aliyun.com/'
  s.author = '盼之电竞'
  s.license = { :type => 'Commercial' }
  s.source = { :git => '' }
  s.platforms = { :ios => '16.4' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = 'AliFaceVerifyModule.swift'
  unless face_sim_skip
    s.vendored_frameworks = 'Vendor/*.framework'
  end
  s.resources = ['Vendor/APBToygerFacade.framework/*.bundle', 'Vendor/ToygerService.framework/*.bundle', 'Vendor/BioAuthEngine.framework/*.bundle']
  s.frameworks = 'UIKit', 'Foundation', 'Security', 'CoreGraphics', 'Accelerate', 'SystemConfiguration', 'AssetsLibrary', 'CoreTelephony', 'QuartzCore', 'CoreLocation', 'ImageIO', 'CoreMedia', 'CoreMotion', 'AVFoundation', 'WebKit', 'AudioToolbox', 'CFNetwork', 'MobileCoreServices', 'AdSupport', 'ReplayKit'
  s.libraries = 'z', 'c++', 'resolv'
  s.pod_target_xcconfig = pod_target_xcconfig
  s.user_target_xcconfig = { 'OTHER_LDFLAGS' => '$(inherited) -ObjC' }
end
