package expo.modules.carrier.auth

import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CarrierAuthModule : Module() {
  private var controller: CarrierAuthController? = null

  private fun controller(): CarrierAuthController {
    return controller ?: CarrierAuthController { state ->
      sendEvent("onStateChange", mapOf("state" to state))
    }.also { controller = it }
  }

  override fun definition() = ModuleDefinition {
    Name("CarrierAuth")
    Events("onStateChange")

    AsyncFunction("checkLoginAvailableAsync") { _: Map<String, String>, key: String, promise: Promise ->
      controller().checkAvailable(appContext.currentActivity, key, promise)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("authorizeAsync") { _: Map<String, String>, key: String, promise: Promise ->
      controller().authorize(appContext.currentActivity, appContext.reactContext, key, promise)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("cancelAsync") { promise: Promise ->
      controller().cancel()
      promise.resolve(null)
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      controller?.destroy()
      controller = null
    }
  }
}
