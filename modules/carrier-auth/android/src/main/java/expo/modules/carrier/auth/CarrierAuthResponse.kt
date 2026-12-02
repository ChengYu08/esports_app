package expo.modules.carrier.auth

import com.mobile.auth.gatewayauth.ResultCode
import com.mobile.auth.gatewayauth.model.TokenRet
import org.json.JSONObject

internal data class CarrierAuthResponse(val code: String, val token: String, val message: String) {
  val isAvailable: Boolean
    get() = code == ResultCode.CODE_SUCCESS || code == ResultCode.CODE_ERROR_ENV_CHECK_SUCCESS

  val cancellationCode: String?
    get() = when (code) {
      ResultCode.CODE_ERROR_USER_SWITCH -> "USER_SWITCHED"
      ResultCode.CODE_ERROR_USER_CANCEL,
      ResultCode.CODE_ERROR_USER_CONTROL_CANCEL_BYBTN,
      ResultCode.CODE_ERROR_USER_CONTROL_CANCEL_BYKEY -> "USER_EXITED"
      else -> null
    }

  companion object {
    fun parse(result: String): CarrierAuthResponse {
      val token = try {
        TokenRet.fromJson(result)
      } catch (_: Exception) {
        null
      }
      val message = try {
        JSONObject(result).optString("msg").take(200)
      } catch (_: Exception) {
        ""
      }
      return CarrierAuthResponse(token?.code ?: "unknown", token?.token.orEmpty(), message)
    }
  }
}
