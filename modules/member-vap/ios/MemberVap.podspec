Pod::Spec.new do |s|
  s.name             = 'MemberVap'
  s.version          = '1.0.0'
  s.summary          = '会员道具 VAP 视图'
  s.homepage         = 'https://github.com/Tencent/vap'
  s.license          = { :type => 'MIT', :file => 'Vendor/LICENSE.txt' }
  s.author           = '盼之电竞'
  s.source           = { :git => '' }
  s.platforms        = { :ios => '15.1' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'CoreMedia', 'CoreVideo', 'Metal', 'MetalKit', 'OpenGLES', 'VideoToolbox'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  # 腾讯内核会从内置源码加载着色器，和九宫格共用运行时 Metal 编译。
  s.source_files = '*.{h,m,swift}', 'Vendor/**/*.{h,m}'
  s.public_header_files = 'MemberVapHostView.h'
  s.private_header_files = 'Vendor/**/*.h'
end
