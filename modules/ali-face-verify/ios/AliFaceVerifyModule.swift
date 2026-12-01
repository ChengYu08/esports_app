import ExpoModulesCore
import UIKit

#if targetEnvironment(simulator)
// 模拟器：阿里人脸 SDK 仅提供真机切片，无法参与模拟器链接（Vendor framework 已在
// 模拟器链接标志中剥离）。这里注册同名模块保持 JS 接口不变，方法统一抛出明确的
// 失败语义；人脸认证请使用真机。
public final class AliFaceVerifyModule: Module {
  private static let simulatorError: NSError = NSError(
    domain: "AliFaceVerify",
    code: 900,
    userInfo: [NSLocalizedDescriptionKey: "模拟器不支持人脸认证，请使用真机"]
  )

  public func definition() -> ModuleDefinition {
    Name("AliFaceVerify")

    AsyncFunction("install") { () -> Bool in
      throw AliFaceVerifyModule.simulatorError
    }.runOnQueue(.main)

    AsyncFunction("getMetaInfo") { () throws -> String in
      throw AliFaceVerifyModule.simulatorError
    }.runOnQueue(.main)

    AsyncFunction("verifyFace") { (_: String, _: [String: Any]?, promise: Promise) in
      promise.resolve([
        "code": 900,
        "success": false,
        "failCode": "SIMULATOR_UNSUPPORTED",
        "reason": "模拟器不支持人脸认证，请使用真机",
      ])
    }.runOnQueue(.main)
  }
}
#else
// 真机：完整接入阿里云金融级实人认证 SDK
import AliyunFaceAuthFacade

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
#endif
