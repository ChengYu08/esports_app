import UIKit

enum CarrierAuthConfiguration {
  static let logTag = "[DEBUG-QUICK-LOGIN]"
  static let timeout: TimeInterval = 8
  private static let protocolBaseURL = "https://djoss.jiaolongge.cn/dj-oss-upload"
  // iOS 协议编码与 RN 侧按平台追加后缀的规则一致。
  static let userAgreementURL = "\(protocolBaseURL)/protocol/protocol.html?code=user_server_ios"
  static let privacyPolicyURL = "\(protocolBaseURL)/protocol/protocol.html?code=user_privacy_ios"
}

// 授权页、协议区和弹窗共用原设计色板。
enum CarrierAuthAppearance {
  static let brandPrimary = UIColor(red: 254.0 / 255, green: 31.0 / 255, blue: 76.0 / 255, alpha: 1)
  static let gray1 = UIColor(red: 26.0 / 255, green: 26.0 / 255, blue: 26.0 / 255, alpha: 1)
  static let gray3 = UIColor(red: 153.0 / 255, green: 153.0 / 255, blue: 153.0 / 255, alpha: 1)
  static let gray9 = UIColor(red: 128.0 / 255, green: 128.0 / 255, blue: 128.0 / 255, alpha: 1)
  static let gray10 = UIColor(red: 102.0 / 255, green: 102.0 / 255, blue: 102.0 / 255, alpha: 1)
  static let gray11 = UIColor(red: 51.0 / 255, green: 51.0 / 255, blue: 51.0 / 255, alpha: 1)
  static let grayBorder = UIColor(red: 235.0 / 255, green: 235.0 / 255, blue: 235.0 / 255, alpha: 1)
  static let linkBlue = UIColor(red: 27.0 / 255, green: 106.0 / 255, blue: 224.0 / 255, alpha: 1)
}
