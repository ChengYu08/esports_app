package expo.modules.carrier.auth

import expo.modules.kotlin.Promise
import java.util.concurrent.atomic.AtomicBoolean

// SDK、页面按钮与主动取消共用一次结算入口，迟到回调不能影响下一次请求。
internal class CarrierAuthSession(
  private val promise: Promise,
  private val checking: Boolean,
  private val onFinish: () -> Unit,
) {
  private val finished = AtomicBoolean(false)
  val isFinished: Boolean get() = finished.get()

  fun resolve(value: Any?) {
    finish { promise.resolve(value) }
  }

  fun reject(code: String, message: String) {
    finish { promise.reject(code, message, null) }
  }

  fun cancel() {
    if (checking) {
      resolve(false)
    } else {
      reject("USER_EXITED", "一键登录失败，请使用其他登录方式")
    }
  }

  private fun finish(settle: () -> Unit) {
    if (finished.compareAndSet(false, true)) {
      onFinish()
      settle()
    }
  }
}
