Pod::Spec.new do |s|
  s.name = 'AliFaceVerify'
  s.version = '2.3.54'
  s.summary = '阿里云实人认证 Expo 模块'
  s.description = '阿里云金融级实人认证 iOS 接入'
  s.homepage = 'https://www.aliyun.com/'
  s.author = '盼游电竞'
  s.license = { :type => 'Commercial' }
  s.source = { :git => '' }
  s.platforms = { :ios => '16.4' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = 'AliFaceVerifyModule.swift'
  s.vendored_frameworks = 'Vendor/*.framework'
  s.resources = ['Vendor/APBToygerFacade.framework/*.bundle', 'Vendor/ToygerService.framework/*.bundle', 'Vendor/BioAuthEngine.framework/*.bundle']
  s.frameworks = 'UIKit', 'Foundation', 'Security', 'CoreGraphics', 'Accelerate', 'SystemConfiguration', 'AssetsLibrary', 'CoreTelephony', 'QuartzCore', 'CoreLocation', 'ImageIO', 'CoreMedia', 'CoreMotion', 'AVFoundation', 'WebKit', 'AudioToolbox', 'CFNetwork', 'MobileCoreServices', 'AdSupport', 'ReplayKit'
  s.libraries = 'z', 'c++', 'resolv'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'OTHER_LDFLAGS' => '-ObjC' }
  s.user_target_xcconfig = { 'OTHER_LDFLAGS' => '$(inherited) -ObjC' }
end
