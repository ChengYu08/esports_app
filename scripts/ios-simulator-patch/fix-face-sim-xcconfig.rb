#!/usr/bin/env ruby
# 模拟器构建支持：从聚合 xcconfig 剥离阿里人脸 SDK（仅真机切片，官方不支持模拟器）。
# 每次 pod install 之后需要重新执行一次本脚本（xcconfig 会被 pod install 重新生成）：
#   ruby ios/fix-face-sim-xcconfig.rb
# 真机构建不受影响；配套的桩实现见 modules/ali-face-verify/ios/AliFaceVerifyModule.swift
# （targetEnvironment(simulator) 桩，模拟器上人脸认证会返回明确失败）。
# 注意：模拟器条件行必须完全替换（不能用 $(inherited)，否则真机清单连同人脸框架一起继承）。

FACE_FRAMEWORKS = %w(
  APBToygerFacade APPSecuritySDK AliyunFaceAuthFacade BioAuthEngine
  DTFIdentityManager DTFUtility ToygerNative ToygerService
  VerifyNativeAbility faceguard
).freeze

%w(Pods-app.debug.xcconfig Pods-app.release.xcconfig).each do |name|
  path = File.join(__dir__, '..', '..', 'ios/Pods/Target Support Files/Pods-app', name)
  abort("未找到 #{path}，请先执行 pod install") unless File.exist?(path)
  text = File.read(path)
  match = text.match(/^OTHER_LDFLAGS = (.*)$/)
  abort("#{name}: 未找到 OTHER_LDFLAGS") unless match
  stripped = match[1].gsub('$(inherited)', '').dup
  FACE_FRAMEWORKS.each { |f| stripped = stripped.gsub("-framework \"#{f}\"", '') }
  stripped = stripped.gsub(/ {2,}/, ' ').strip
  conditional = "OTHER_LDFLAGS[sdk=iphonesimulator*] = -ObjC -Wl,-undefined,dynamic_lookup #{stripped}\n"
  if text.include?('OTHER_LDFLAGS[sdk=iphonesimulator*]')
    text = text.lines.reject { |l| l.start_with?('OTHER_LDFLAGS[sdk=iphonesimulator*]') }.join
  end
  text += "\n#{conditional}"
  File.write(path, text)
  puts "#{name}: 已写入模拟器链接条件行"
end
