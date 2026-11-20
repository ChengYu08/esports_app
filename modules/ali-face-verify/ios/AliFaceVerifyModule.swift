import ExpoModulesCore
import AliyunFaceAuthFacade
import UIKit

public final class AliFaceVerifyModule: Module {
  private var installed = false
  private var busy = false

  public func definition() -> ModuleDefinition {
    Name("AliFaceVerify")

    AsyncFunction("install") { () -> Bool in
      if !self.installed {
        AliyunFaceAuthFacade.initSDK()
        self.installed = true
      }
      return true
    }.runOnQueue(.main)

    AsyncFunction("getMetaInfo") { () throws -> String in
      guard self.installed else {
        throw NSError(domain: "AliFaceVerify", code: 1, userInfo: [NSLocalizedDescriptionKey: "请先初始化人脸认证"])
      }
      let data = try JSONSerialization.data(withJSONObject: AliyunFaceAuthFacade.getMetaInfo())
      guard let result = String(data: data, encoding: .utf8) else {
        throw NSError(domain: "AliFaceVerify", code: 2, userInfo: [NSLocalizedDescriptionKey: "设备信息生成失败"])
      }
      return result
    }.runOnQueue(.main)

    AsyncFunction("verifyFace") { (certifyId: String, options: [String: Any]?, promise: Promise) in
      guard !certifyId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
        promise.resolve(["code": -1, "success": false, "failCode": "INVALID_PARAM", "reason": "认证标识缺失"])
        return
      }
      guard !self.busy else {
        promise.resolve(["code": -1, "success": false, "failCode": "BUSY", "reason": "人脸认证正在进行中"])
        return
      }
      guard let controller = self.appContext?.utilities?.currentViewController() else {
        promise.resolve(["code": -1, "success": false, "failCode": "NO_ACTIVITY", "reason": "请在前台页面发起人脸认证"])
        return
      }
      self.busy = true
      var params: [String: Any] = ["currentCtr": controller]
      if options?["useVideo"] as? Bool == true {
        params["returnVideo"] = "true"
      }
      AliyunFaceAuthFacade.verify(with: certifyId, extParams: params) { response in
        DispatchQueue.main.async {
          self.busy = false
          let code = Int(response.code.rawValue)
          promise.resolve(["code": code, "success": code == 1000, "reason": response.reason ?? ""])
        }
      }
    }.runOnQueue(.main)
  }
}
