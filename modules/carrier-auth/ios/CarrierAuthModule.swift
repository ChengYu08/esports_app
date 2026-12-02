import ExpoModulesCore
import UIKit

public class CarrierAuthModule: Module {
  private var controller: CarrierAuthController?

  private func authController() -> CarrierAuthController {
    if let controller {
      return controller
    }
    let controller = CarrierAuthController { [weak self] state in
      self?.sendEvent("onStateChange", ["state": state])
    }
    self.controller = controller
    return controller
  }

  public func definition() -> ModuleDefinition {
    Name("CarrierAuth")
    Events("onStateChange")

    AsyncFunction("checkLoginAvailableAsync") { (_: [String: String], key: String, promise: Promise) in
      self.authController().checkAvailable(key: key, promise: promise)
    }.runOnQueue(DispatchQueue.main)

    AsyncFunction("authorizeAsync") { (_: [String: String], key: String, promise: Promise) in
      self.authController().authorize(
        controller: self.appContext?.utilities?.currentViewController(),
        key: key,
        promise: promise
      )
    }.runOnQueue(DispatchQueue.main)

    AsyncFunction("cancelAsync") { (promise: Promise) in
      self.authController().cancel()
      promise.resolve(nil)
    }.runOnQueue(DispatchQueue.main)

    OnDestroy {
      let controller = self.controller
      self.controller = nil
      DispatchQueue.main.async {
        controller?.cancel()
      }
    }
  }
}
