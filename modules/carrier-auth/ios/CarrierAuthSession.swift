import ExpoModulesCore

// 仅在主线程结算；SDK、页面按钮与主动取消共用同一完成标记。
final class CarrierAuthSession {
  private let promise: Promise
  private let checking: Bool
  private let onFinish: () -> Void
  private(set) var isFinished = false

  init(promise: Promise, checking: Bool, onFinish: @escaping () -> Void) {
    self.promise = promise
    self.checking = checking
    self.onFinish = onFinish
  }

  func resolve(_ value: Any?) {
    finish { promise.resolve(value) }
  }

  func reject(_ code: String, _ message: String) {
    finish { promise.reject(code, message) }
  }

  func cancel() {
    if checking {
      resolve(false)
    } else {
      reject("USER_EXITED", "一键登录失败，请使用其他登录方式")
    }
  }

  private func finish(_ settle: () -> Void) {
    guard !isFinished else {
      return
    }
    isFinished = true
    onFinish()
    settle()
  }
}
