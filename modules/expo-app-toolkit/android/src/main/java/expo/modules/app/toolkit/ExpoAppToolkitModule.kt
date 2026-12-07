package expo.modules.app.toolkit

import android.net.Uri
import android.os.Build
import android.content.pm.PackageManager
import android.provider.Settings
import android.webkit.WebSettings
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import io.rong.push.RongPushClient
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class ExpoAppToolkitModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ExpoAppToolkit")

    Events("onRongPushClick", "onOaidCertificateStatus")

    OnCreate {
      MsaOaidManager.onCertificateStatus = { status -> sendEvent("onOaidCertificateStatus", status) }
    }

    OnDestroy { MsaOaidManager.onCertificateStatus = null }

    OnNewIntent { intent ->
      if (intent.getBooleanExtra("rong_push_click", false)) {
        sendEvent("onRongPushClick", emptyMap())
      }
    }

    Function("consumeRongPushClick") {
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      val prefs = context.getSharedPreferences("rong_push", android.content.Context.MODE_PRIVATE)
      val pending = prefs.getBoolean("pending_conversation_list", false)
      if (pending) {
        prefs.edit().remove("pending_conversation_list").apply()
      }
      pending
    }

    AsyncFunction("clearRongPushNotifications") {
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      // 当前离线推送仅有聊天消息；新增其他推送类型时须改为按类型清理。
      RongPushClient.clearAllPushNotifications(context)
    }

    AsyncFunction("clearAllNotifications") {
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      RongPushClient.clearAllNotifications(context)
    }

    Function("canRequestPackageInstalls") {
      canRequestPackageInstalls()
    }

    AsyncFunction("md5File") Coroutine { uri: String ->
      withContext(Dispatchers.IO) { md5File(uri) }
    }

    AsyncFunction("getOAID") Coroutine { ->
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      MsaOaidManager.getOaid(context)
    }

    AsyncFunction("getAndroidId") Coroutine { ->
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      if (!PrivacyConsentState.isAccepted(context)) {
        ""
      } else {
        runCatching {
          Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID).orEmpty()
        }.getOrDefault("")
      }
    }

    AsyncFunction("getWebViewUserAgent") Coroutine { ->
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      if (!PrivacyConsentState.isAccepted(context)) {
        ""
      } else {
        withContext(Dispatchers.Main) {
          runCatching { WebSettings.getDefaultUserAgent(context) }.getOrDefault("")
        }
      }
    }

    AsyncFunction("getAttributionAppInfo") Coroutine { ->
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      if (!PrivacyConsentState.isAccepted(context)) {
        emptyMap<String, Any>()
      } else {
        val packageInfo = context.packageManager.getPackageInfo(context.packageName, 0)
        val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) packageInfo.longVersionCode else {
          @Suppress("DEPRECATION")
          packageInfo.versionCode.toLong()
        }
        mapOf(
          "packageName" to context.packageName,
          "versionCode" to versionCode,
          "versionName" to (packageInfo.versionName ?: ""),
          "firstInstallTime" to packageInfo.firstInstallTime,
          "lastUpdateTime" to packageInfo.lastUpdateTime,
        )
      }
    }

    AsyncFunction("getPzChannel") Coroutine { ->
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      if (!PrivacyConsentState.isAccepted(context)) {
        ""
      } else {
        runCatching {
          val info = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
          info.metaData?.get("PZ_CHANNEL")?.toString().orEmpty()
        }.getOrDefault("")
      }
    }

    Function("getOaidCertificateState") {
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      MsaOaidManager.getCertificateState(context)
    }

    AsyncFunction("installOaidCertificate") Coroutine {
      applicationId: String,
      certVersion: Int,
      fileUri: String,
      md5: String,
      fileName: String ->
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      withContext(Dispatchers.IO) {
        MsaOaidManager.installCertificate(
          context,
          applicationId,
          certVersion,
          fileUri,
          md5,
          fileName,
        )
      }
    }

    AsyncFunction("clearOaidCertificate") Coroutine { version: Int, md5: String ->
      val context = appContext.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      withContext(Dispatchers.IO) { MsaOaidManager.clearCertificate(context, version, md5) }
    }

    Function("markPrivacyConsentAccepted") {
      val context = appContext?.reactContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
      PrivacyConsentState.markAccepted(context)
      RongPushHook.tryInit()
      UmengConsentHook.tryInit()
      MsaOaidManager.initialize(context)
    }
  }

  /**
   * Android 8+ 判断"安装未知应用"授权状态的官方 API；
   * 低版本系统没有该开关，声明即可装，视为已授权。
   * 前提：APK manifest 必须声明 REQUEST_INSTALL_PACKAGES，否则恒为 false。
   */
  private fun canRequestPackageInstalls(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
    val context = appContext?.reactContext
      ?: throw CodedException("ERR_MISSING_CONTEXT", "React context is not available", null)
    return context.packageManager.canRequestPackageInstalls()
  }

  /** 流式计算文件 MD5（64KB 缓冲），返回小写 32 位 hex；downloadAsync 返回的 uri 含百分号编码，须经 Uri 解码为真实路径 */
  private fun md5File(uri: String): String {
    val path = Uri.parse(uri).path ?: uri
    val file = File(path)
    if (!file.exists()) {
      throw CodedException("ERR_FILE_NOT_FOUND", "文件不存在: $path", null)
    }
    val digest = MessageDigest.getInstance("MD5")
    FileInputStream(file).use { input ->
      val buffer = ByteArray(64 * 1024)
      while (true) {
        val read = input.read(buffer)
        if (read == -1) break
        digest.update(buffer, 0, read)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }
}
