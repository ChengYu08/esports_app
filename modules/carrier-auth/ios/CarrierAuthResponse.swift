import Foundation

enum CarrierAuthResponse: Equatable {
  case presented
  case authorized(String)
  case cancelled(String)
  case failed
  case intermediate(String)

  static func code(_ result: [AnyHashable: Any]?) -> String {
    result?["resultCode"] as? String ?? "unknown"
  }

  static func parse(_ result: [AnyHashable: Any]) -> CarrierAuthResponse {
    let code = code(result)
    if code == "600001" {
      return .presented
    }
    if code == "600000", let token = result["token"] as? String, !token.isEmpty {
      return .authorized(token)
    }
    if code == "700001" {
      return .cancelled("USER_SWITCHED")
    }
    if ["700000", "700010", "700011", "700020"].contains(code) {
      return .cancelled("USER_EXITED")
    }
    // 保留 SDK 交互码及未知中间事件，避免点击协议时提前关闭授权页。
    let interactions: Set<String> = ["700002", "700003", "700004", "700005", "700006", "700007", "700008", "700009"]
    if (code.hasPrefix("6") && code != "600000" && code != "600001")
      || (code.hasPrefix("7") && !interactions.contains(code)) {
      return .failed
    }
    return .intermediate(code)
  }
}
