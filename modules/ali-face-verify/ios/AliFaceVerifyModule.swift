import ExpoModulesCore
import UIKit

// 模拟器构建（ALI_FACE_SIM=1 pod install）不链接真机专用的人脸 SDK，
// 通过编译条件跳过 SDK 引用：JS 接口保持不变，调用时返回明确的错误提示
#if !ALI_FACE_SIM_SKIP_SDK
import AliyunFaceAuthFacade
#endif

public final class AliFaceVerifyModule: Module {
  // SDK 相关状态只在链接了人脸 SDK 的构建里使用
  #if !ALI_FACE_SIM_SKIP_SDK
  private var installed = false
  private var busy = false
  #endif

  public func definition() -> ModuleDefinition {
    Name("AliFaceVerify")

    AsyncFunction("install") { () -> Bool in
      #if !ALI_FACE_SIM_SKIP_SDK
      if !self.installed {
        AliyunFaceAuthFacade.initSDK()
        self.installed = true
      }
      #endif
      return true
    }.runOnQueue(.main)

    AsyncFunction("getMetaInfo") { () throws -> String in
      #if ALI_FACE_SIM_SKIP_SDK
      throw NSError(domain: "AliFaceVerify", code: -9, userInfo: [NSLocalizedDescriptionKey: "模拟器不支持人脸认证，请在真机上使用"])
      #else
      guard self.installed else {
        throw NSError(domain: "AliFaceVerify", code: 1, userInfo: [NSLocalizedDescriptionKey: "请先初始化人脸认证"])
      }
      let data = try JSONSerialization.data(withJSONObject: AliyunFaceAuthFacade.getMetaInfo())
      guard let result = String(data: data, encoding: .utf8) else {
        throw NSError(domain: "AliFaceVerify", code: 2, userInfo: [NSLocalizedDescriptionKey: "设备信息生成失败"])
      }
      return result
      #endif
    }.runOnQueue(.main)

    AsyncFunction("verifyFace") { (certifyId: String, options: [String: Any]?, promise: Promise) in
      #if ALI_FACE_SIM_SKIP_SDK
      promise.resolve(["code": -9, "success": false, "failCode": "SIMULATOR_NOT_SUPPORTED", "reason": "模拟器不支持人脸认证，请在真机上使用"])
      #else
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
      #endif
    }.runOnQueue(.main)
  }
}
