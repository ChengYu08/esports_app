package expo.modules.carrier.auth

import android.content.Context

internal object CarrierAuthConfiguration {
  const val TAG = "CarrierAuth"
  const val TIMEOUT_MILLIS = 8000
  private const val PROTOCOL_BASE_URL = "https://qq.sccdlh.cn"
  const val USER_AGREEMENT_URL = "$PROTOCOL_BASE_URL/pages/user_server_ios"
  const val PRIVACY_POLICY_URL = "$PROTOCOL_BASE_URL/pages/user_privacy_ios"
}

internal fun dp(context: Context, value: Float): Int =
  (value * context.resources.displayMetrics.density).toInt()
