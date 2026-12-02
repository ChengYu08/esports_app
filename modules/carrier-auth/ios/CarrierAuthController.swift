import ATAuthSDK
import ExpoModulesCore
import UIKit

final class CarrierAuthController {
  private let handler = TXCommonHandler.sharedInstance()
  private let sendState: (String) -> Void
  private var session: CarrierAuthSession?

  init(sendState: @escaping (String) -> Void) {
    self.sendState = sendState
  }

  func checkAvailable(key: String, promise: Promise) {
    guard validate(key: key, promise: promise, checking: true) else {
      return
    }
    let request = begin(promise: promise, checking: true)
    sendState("checking")
    initialize(key: key, request: request) { initialized in
      guard initialized else {
        self.sendState("unavailable")
        request.resolve(false)
        return
      }
      self.handler.checkEnvAvailable(with: .loginToken, complete: { result in
        self.onMain(request) {
          let available = CarrierAuthResponse.code(result) == "600000"
          self.sendState(available ? "available" : "unavailable")
          request.resolve(available)
        }
      })
    }
  }

  func authorize(controller: UIViewController?, key: String, promise: Promise) {
    guard validate(key: key, promise: promise, checking: false) else {
      return
    }
    guard let controller else {
      promise.reject("NO_VIEW_CONTROLLER", "一键登录需要在前台页面中调用")
      return
    }
    let request = begin(promise: promise, checking: false)
    sendState("authorizing")
    initialize(key: key, request: request) { initialized in
      guard initialized else {
        self.sendState("unavailable")
        request.reject("SDK_INIT_FAILED", "阿里云号码认证 SDK 初始化失败")
        return
      }
      let size = controller.view.window?.bounds.size ?? controller.view.bounds.size
      let model = CarrierAuthPage.makeModel(
        screenSize: size,
        onUserExit: { self.cancelFromPage(request, switched: false) },
        onUserSwitch: { self.cancelFromPage(request, switched: true) }
      )
      self.handler.getLoginToken(withTimeout: CarrierAuthConfiguration.timeout, controller: controller, model: model) { result in
        self.onMain(request) {
          switch CarrierAuthResponse.parse(result) {
          case .presented:
            NSLog("\(CarrierAuthConfiguration.logTag) iOS 授权页已展示")
          case .authorized(let token):
            request.resolve(["spToken": token])
          case .cancelled(let code):
            self.sendState("cancelled")
            request.reject(code, "一键登录失败，请使用其他登录方式")
          case .failed:
            self.sendState("unavailable")
            request.reject("AUTHORIZATION_FAILED", "一键登录失败，请使用其他登录方式")
          case .intermediate(let code):
            NSLog("\(CarrierAuthConfiguration.logTag) iOS 忽略中间回调：code=\(code)")
          }
        }
      }
    }
  }

  func cancel() {
    if let session {
      session.cancel()
    } else {
      handler.cancelLoginVC(animated: true, complete: nil)
    }
    sendState("cancelled")
  }

  private func validate(key: String, promise: Promise, checking: Bool) -> Bool {
    guard !key.isEmpty else {
      if checking {
        sendState("unavailable")
        promise.resolve(false)
      } else {
        promise.reject("MISSING_AUTH_KEY", "未配置阿里云号码认证 iOS key")
      }
      return false
    }
    guard session == nil else {
      promise.reject("AUTH_IN_PROGRESS", "一键登录请求正在进行中")
      return false
    }
    return true
  }

  private func begin(promise: Promise, checking: Bool) -> CarrierAuthSession {
    let request = CarrierAuthSession(promise: promise, checking: checking) { [weak self] in
      self?.session = nil
      if !checking {
        self?.handler.cancelLoginVC(animated: true, complete: nil)
      }
    }
    session = request
    return request
  }

  private func initialize(key: String, request: CarrierAuthSession, completion: @escaping (Bool) -> Void) {
    handler.setAuthSDKInfo(key) { result in
      self.onMain(request) {
        completion(CarrierAuthResponse.code(result) == "600000")
      }
    }
  }

  private func cancelFromPage(_ request: CarrierAuthSession, switched: Bool) {
    onMain(request) {
      self.sendState("cancelled")
      request.reject(switched ? "USER_SWITCHED" : "USER_EXITED", "一键登录失败，请使用其他登录方式")
    }
  }

  private func onMain(_ request: CarrierAuthSession, action: @escaping () -> Void) {
    DispatchQueue.main.async {
      guard self.session === request, !request.isFinished else {
        return
      }
      action()
    }
  }
}
