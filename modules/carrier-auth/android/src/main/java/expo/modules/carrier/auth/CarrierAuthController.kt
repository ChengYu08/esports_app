package expo.modules.carrier.auth

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.mobile.auth.gatewayauth.PhoneNumberAuthHelper
import com.mobile.auth.gatewayauth.ResultCode
import com.mobile.auth.gatewayauth.TokenResultListener
import expo.modules.kotlin.Promise
import org.json.JSONObject

internal class CarrierAuthController(private val sendState: (String) -> Unit) {
  private val mainHandler = Handler(Looper.getMainLooper())
  private val activities = CarrierAuthActivityTracker()
  private var helper: PhoneNumberAuthHelper? = null
  private var session: CarrierAuthSession? = null
  private var privacyDialog: CarrierAuthPrivacyDialog? = null

  fun checkAvailable(activity: Activity?, key: String, promise: Promise) {
    if (!validate(activity, key, promise, checking = true)) {
      return
    }
    val request = begin(promise, checking = true)
    sendState("checking")
    val sdk = createHelper(activity!!, object : TokenResultListener {
      override fun onTokenSuccess(result: String) = onMain(request) {
        val response = CarrierAuthResponse.parse(result)
        Log.i(CarrierAuthConfiguration.TAG, "环境检查结束：code=${response.code}, available=${response.isAvailable}")
        sendState(if (response.isAvailable) "available" else "unavailable")
        request.resolve(response.isAvailable)
      }

      override fun onTokenFailed(result: String) = onMain(request) {
        val response = CarrierAuthResponse.parse(result)
        Log.w(CarrierAuthConfiguration.TAG, "环境检查失败：code=${response.code}, message=${response.message}")
        sendState("unavailable")
        request.resolve(false)
      }
    })
    sdk.setAuthSDKInfo(key)
    sdk.checkEnvAvailable(PhoneNumberAuthHelper.SERVICE_TYPE_LOGIN)
  }

  fun authorize(activity: Activity?, context: Context?, key: String, promise: Promise) {
    if (!validate(activity, key, promise, checking = false)) {
      return
    }
    val host = activity!!
    val request = begin(promise, checking = false)
    sendState("authorizing")
    activities.start(host)
    val sdk = createHelper(host, object : TokenResultListener {
      override fun onTokenSuccess(result: String) = onMain(request) {
        val response = CarrierAuthResponse.parse(result)
        when {
          response.code == ResultCode.CODE_START_AUTHPAGE_SUCCESS -> {
            Log.i(CarrierAuthConfiguration.TAG, "授权页已展示")
          }
          response.code == ResultCode.CODE_SUCCESS && response.token.isNotBlank() -> {
            request.resolve(mapOf("spToken" to response.token))
          }
          else -> {
            request.reject("AUTHORIZATION_FAILED", "一键登录没有返回有效授权结果")
          }
        }
      }

      override fun onTokenFailed(result: String) = onMain(request) {
        val response = CarrierAuthResponse.parse(result)
        val cancellationCode = response.cancellationCode
        Log.i(CarrierAuthConfiguration.TAG, "授权结束：code=${response.code}, message=${response.message}")
        sendState(if (cancellationCode != null) "cancelled" else "unavailable")
        request.reject(cancellationCode ?: "AUTHORIZATION_FAILED", "一键登录失败，请使用其他登录方式")
      }
    })
    val page = CarrierAuthPage(sdk)
    privacyDialog = CarrierAuthPrivacyDialog(sdk)
    sdk.setAuthSDKInfo(key)
    sdk.setAuthUIConfig(page.configuration(host))
    page.registerCustomViews(
      context = context ?: host,
      onUserExit = { cancelFromPage(request, switched = false) },
      onUserSwitch = { cancelFromPage(request, switched = true) },
    )
    sdk.setUIClickListener { code, _, json ->
      onMain(request) {
        if (code == ResultCode.CODE_ERROR_USER_LOGIN_BTN) {
          val checked = try {
            JSONObject(json).optBoolean("isChecked")
          } catch (_: Exception) {
            sdk.queryCheckBoxIsChecked()
          }
          if (!checked) {
            activities.current(host)?.let { privacyDialog?.show(it) }
          }
        }
      }
    }
    sdk.getLoginToken(host, CarrierAuthConfiguration.TIMEOUT_MILLIS)
  }

  fun cancel() {
    val request = session
    if (request != null) {
      request.cancel()
    } else {
      releaseAuthorization()
    }
    sendState("cancelled")
  }

  fun destroy() {
    mainHandler.post {
      cancel()
      helper = null
    }
  }

  private fun validate(activity: Activity?, key: String, promise: Promise, checking: Boolean): Boolean {
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "一键登录需要在前台页面中调用", null)
      return false
    }
    if (key.isBlank()) {
      if (checking) {
        sendState("unavailable")
        promise.resolve(false)
      } else {
        promise.reject("MISSING_AUTH_KEY", "未配置阿里云号码认证 Android key", null)
      }
      return false
    }
    // SDK 是单例，环境检查和授权不能同时替换其监听器。
    if (session != null) {
      promise.reject("AUTH_IN_PROGRESS", "一键登录请求正在进行中", null)
      return false
    }
    return true
  }

  private fun begin(promise: Promise, checking: Boolean): CarrierAuthSession {
    val request = CarrierAuthSession(promise, checking) {
      session = null
      helper?.setAuthListener(null)
      if (!checking) {
        releaseAuthorization()
      }
    }
    session = request
    return request
  }

  private fun createHelper(activity: Activity, listener: TokenResultListener): PhoneNumberAuthHelper {
    return PhoneNumberAuthHelper.getInstance(activity.applicationContext, listener).also {
      helper = it
      it.reporter.setLoggerEnable(false)
    }
  }

  private fun cancelFromPage(request: CarrierAuthSession, switched: Boolean) = onMain(request) {
    sendState("cancelled")
    request.reject(if (switched) "USER_SWITCHED" else "USER_EXITED", "一键登录失败，请使用其他登录方式")
  }

  private fun releaseAuthorization() {
    privacyDialog?.dismiss()
    privacyDialog = null
    helper?.setAuthListener(null)
    helper?.setUIClickListener(null)
    helper?.removeAuthRegisterViewConfig()
    helper?.quitLoginPage()
    activities.stop()
  }

  private fun onMain(request: CarrierAuthSession, action: () -> Unit) {
    mainHandler.post {
      if (session === request && !request.isFinished) {
        action()
      }
    }
  }
}
