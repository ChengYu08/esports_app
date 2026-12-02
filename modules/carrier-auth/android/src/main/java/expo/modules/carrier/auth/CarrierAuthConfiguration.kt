package expo.modules.carrier.auth

import android.content.Context

internal object CarrierAuthConfiguration {
  const val TAG = "CarrierAuth"
  const val TIMEOUT_MILLIS = 8000
  private const val PROTOCOL_BASE_URL = "https://djoss.jiaolongge.cn/dj-oss-upload"
  const val USER_AGREEMENT_URL = "$PROTOCOL_BASE_URL/protocol/protocol.html?code=user_server"
  const val PRIVACY_POLICY_URL = "$PROTOCOL_BASE_URL/protocol/protocol.html?code=user_privacy"
}

internal fun dp(context: Context, value: Float): Int =
  (value * context.resources.displayMetrics.density).toInt()
