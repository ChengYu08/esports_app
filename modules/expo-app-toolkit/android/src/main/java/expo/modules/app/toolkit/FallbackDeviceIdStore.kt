package expo.modules.app.toolkit

import java.security.SecureRandom

/** OAID 不可用时生成并复用本地设备标识。 */
internal class FallbackDeviceIdStore {
  private val random = SecureRandom()

  @Synchronized
  fun getOrCreate(read: () -> String?, save: (String) -> Boolean): String {
    val cached = read()
    if (cached != null && VALID_ID.matches(cached)) {
      return cached
    }

    val generated = buildString {
      append(PREFIX)
      repeat(44) { append(CHARS[random.nextInt(CHARS.length)]) }
    }
    // 持久化失败时不使用临时值，避免同一设备产生多个不稳定标识。
    return if (save(generated)) generated else ""
  }

  private companion object {
    const val PREFIX = "pzdj"
    const val CHARS = "0123456789abcdefghijklmnopqrstuvwxyz"
    val VALID_ID = Regex("^pzdj[0-9a-z]{44}$")
  }
}
