package expo.modules.app.toolkit

import android.content.Context
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.bun.miitmdid.core.MdidSdkHelper
import com.bun.miitmdid.interfaces.IIdentifierListener
import com.bun.miitmdid.interfaces.IdSupplier
import com.umeng.commonsdk.UMConfigure
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import kotlin.coroutines.resume

/** MSA OAID 初始化、证书选择与动态证书安装。 */
object MsaOaidManager {
  private const val TAG = "MsaOaidManager"
  private const val ASSETS_CERT_FILE = "com.esportsapp.apps.cert.pem"
  private const val ASSETS_CERT_VERSION = 1
  private const val CERT_DIRECTORY = "oaid_cert"
  private const val CERT_FILE = "dynamic.cert.pem"
  private const val META_FILE = "meta.json"
  private const val TEMP_CERT_FILE = "dynamic.cert.pem.tmp"
  private const val TEMP_META_FILE = "meta.json.tmp"
  private const val TRANSACTION_FILE = "install.json"
  private const val STATE_PREFS = "oaid_certificate_state"
  @Volatile var onCertificateStatus: ((Map<String, Any>) -> Unit)? = null

  private val initStarted = AtomicBoolean(false)
  private val handler = Handler(Looper.getMainLooper())
  private val waiters = CopyOnWriteArrayList<(String) -> Unit>()
  private val fallbackDeviceIdStore = FallbackDeviceIdStore()
  private val umengOaidMutex = Mutex()

  @Volatile
  private var umengOaid = ""

  @Volatile
  private var initialized = false

  @Volatile
  private var currentOaid = ""

  @Volatile
  private var initAttempts = 0

  private fun debugLog(context: Context, message: String) {
    if (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) {
      Log.d(TAG, message)
    }
  }

  fun initialize(context: Context) {
    if (!PrivacyConsentState.isAccepted(context.applicationContext)) {
      debugLog(context, "Privacy consent not granted; skipping OAID initialization")
      return
    }
    if (!initStarted.compareAndSet(false, true)) {
      debugLog(context, "OAID initialization already started; ignoring duplicate request")
      return
    }
    debugLog(context, "Starting MSA SDK initialization")
    initializeSdk(context.applicationContext)
  }

  suspend fun getOaid(context: Context): String {
    val appContext = context.applicationContext
    if (!PrivacyConsentState.isAccepted(appContext)) {
      debugLog(appContext, "OAID lookup skipped: privacy consent not granted")
      return ""
    }
    debugLog(appContext, "Starting OAID lookup: trying MSA first")
    val result = if (initialized) currentOaid else {
      initialize(appContext)
      withTimeoutOrNull(10_000L) {
        suspendCancellableCoroutine { continuation ->
          if (initialized) {
            continuation.resume(currentOaid)
          } else {
            val waiter: (String) -> Unit = { value ->
              if (continuation.isActive) continuation.resume(value)
            }
            waiters.add(waiter)
            continuation.invokeOnCancellation { waiters.remove(waiter) }
            if (initialized && waiters.remove(waiter)) waiter(currentOaid)
          }
        }
      }.orEmpty()
    }
    if (result.isNotBlank()) {
      debugLog(appContext, "OAID source: MSA")
      return result
    }
    if (currentOaid.isNotBlank()) {
      debugLog(appContext, "OAID source: MSA (received after wait)")
      return currentOaid
    }
    debugLog(appContext, "MSA OAID unavailable or timed out; trying Umeng")
    val umengResult = getUmengOaid(appContext)
    // 等待期间 MSA 可能返回真实 OAID，仍优先使用 MSA 的结果。
    val msaResult = currentOaid
    if (msaResult.isNotBlank()) {
      debugLog(appContext, "OAID source: MSA (received while waiting for Umeng)")
      return msaResult
    }
    if (umengResult.isNotBlank()) {
      debugLog(appContext, "OAID source: Umeng")
      return umengResult
    }
    debugLog(appContext, "Umeng OAID unavailable; trying local fallback ID")
    val fallback = getFallbackDeviceId(appContext)
    debugLog(appContext, if (fallback.isNotBlank()) "OAID source: local fallback ID" else "OAID lookup failed: local fallback ID unavailable")
    return fallback
  }

  private suspend fun getUmengOaid(context: Context): String = umengOaidMutex.withLock {
    if (umengOaid.isNotBlank()) {
      debugLog(context, "Using cached Umeng OAID")
      return@withLock umengOaid
    }
    debugLog(context, "Requesting Umeng OAID")
    val result = withTimeoutOrNull(3_000L) {
      suspendCancellableCoroutine { continuation ->
        val completed = AtomicBoolean(false)
        val finish: (String) -> Unit = { value ->
          if (completed.compareAndSet(false, true)) continuation.resume(value)
        }
        try {
          UMConfigure.getOaid(context) { value -> finish(value.orEmpty()) }
        } catch (error: Exception) {
          debugLog(context, "Umeng OAID request failed: ${error.javaClass.simpleName}")
          finish("")
        } catch (error: LinkageError) {
          debugLog(context, "Umeng OAID linkage failed: ${error.javaClass.simpleName}")
          finish("")
        }
      }
    }
    when {
      result == null -> debugLog(context, "Umeng OAID request timed out")
      result.isBlank() -> debugLog(context, "Umeng OAID returned empty")
      else -> {
        debugLog(context, "Umeng OAID received")
        umengOaid = result
      }
    }
    result.orEmpty()
  }

  private fun getFallbackDeviceId(context: Context): String {
    val prefs = context.getSharedPreferences("oaid_fallback", Context.MODE_PRIVATE)
    return runCatching {
      fallbackDeviceIdStore.getOrCreate(
        read = { prefs.getString("device_id", null) },
        save = {
          val saved = prefs.edit().putString("device_id", it).commit()
          debugLog(context, if (saved) "Local fallback ID generated and saved" else "Failed to save local fallback ID")
          saved
        },
      )
    }.getOrElse {
      debugLog(context, "Failed to read or generate local fallback ID: ${it.javaClass.simpleName}")
      ""
    }
  }

  @Synchronized
  fun getCertificateState(context: Context): Map<String, Any> {
    recoverCertificateFiles(context)
    val prefs = context.getSharedPreferences(STATE_PREFS, Context.MODE_PRIVATE)
    return mapOf(
    "applicationId" to context.packageName,
    "assetsCertVersion" to ASSETS_CERT_VERSION,
    "localCertVersion" to (readMeta(context)?.optInt("certVersion", 0)
      .takeIf { isLocalCertificateValid(context) } ?: 0),
    "storedCertVersion" to (readMeta(context)?.optInt("certVersion", 0) ?: 0),
    "storedCertMd5" to (readMeta(context)?.optString("md5", "") ?: ""),
    "failedCertVersion" to prefs.getInt("failedVersion", 0),
    "failedCertMd5" to (prefs.getString("failedMd5", "") ?: ""),
    "initializationStatus" to (prefs.getString("status", "") ?: ""),
    "initializationSource" to (prefs.getString("source", "") ?: ""),
    "initializationVersion" to prefs.getInt("version", 0),
    "initializationReason" to (prefs.getString("reason", "") ?: ""),
    "certificateCleared" to prefs.getBoolean("cleared", false),
  )
  }

  @Synchronized
  fun installCertificate(
    context: Context,
    applicationId: String,
    certVersion: Int,
    fileUri: String,
    md5: String,
    fileName: String,
  ): Boolean {
    recoverCertificateFiles(context)
    if (applicationId != context.packageName) {
      debugLog(context, "Skipping certificate download: application ID mismatch")
      return false
    }
    if (certVersion <= ASSETS_CERT_VERSION) {
      debugLog(context, "Skipping certificate download: version $certVersion is not newer than the embedded certificate")
      return false
    }
    if (!md5.matches(Regex("(?i)^[a-f0-9]{32}$"))) {
      debugLog(context, "Skipping certificate installation: invalid MD5 format")
      return false
    }
    val localVersion = if (isLocalCertificateValid(context)) readMeta(context)?.optInt("certVersion", 0) ?: 0 else 0
    if (certVersion <= localVersion) {
      debugLog(context, "Skipping certificate download: remote version $certVersion is not newer than local version $localVersion")
      return false
    }
    debugLog(context, "Installing dynamic certificate, version=$certVersion")

    val directory = certificateDirectory(context)
    val temporary = File(directory, TEMP_CERT_FILE)
    val temporaryMeta = File(directory, TEMP_META_FILE)
    return try {
      val uri = Uri.parse(fileUri)
      require(uri.scheme == "file") { "证书必须是本地文件" }
      val source = File(requireNotNull(uri.path)).canonicalFile
      val cache = context.cacheDir.canonicalFile
      require(source.path.startsWith(cache.path + File.separator)) { "证书必须位于应用缓存目录" }
      source.inputStream().use { input ->
        FileOutputStream(temporary).use { output -> input.copyTo(output); output.fd.sync() }
      }
      if (temporary.length() == 0L) throw IllegalStateException("证书文件为空")
      if (!fileMd5(temporary).equals(md5, ignoreCase = true)) {
        debugLog(context, "Dynamic certificate MD5 verification failed")
        throw IllegalStateException("证书MD5校验失败")
      }
      val metadata = JSONObject()
        .put("applicationId", applicationId)
        .put("certVersion", certVersion)
        .put("md5", md5.lowercase(Locale.ROOT))
        .put("fileName", fileName)
      FileOutputStream(temporaryMeta).use { output ->
        output.write(metadata.toString().toByteArray(Charsets.UTF_8))
        output.fd.sync()
      }
      replaceCertificateFiles(context, temporary, temporaryMeta)
      debugLog(context, "Dynamic certificate verified and saved, version=$certVersion; it will be used on next launch")
      true
    } catch (error: Exception) {
      recoverCertificateFiles(context)
      debugLog(context, "Dynamic certificate installation failed: ${error.javaClass.simpleName}")
      temporary.delete()
      temporaryMeta.delete()
      false
    }
  }

  @Synchronized
  private fun initializeSdk(context: Context, forceAssets: Boolean = false) {
    recoverCertificateFiles(context)
    initAttempts += 1
    try {
      // MSA AAR 要求先加载原生库，再访问 MdidSdkHelper。
      System.loadLibrary("msaoaidsec")
    } catch (error: LinkageError) {
      debugError(context, "MSA native library load failed", error)
      recordStatus(context, "failure", "sdk", 0, "native_library_load_failed", false)
      finishInitialization("")
      return
    }
    val dynamicMeta = readMeta(context)
    val validDynamic = isLocalCertificateValid(context)
    val invalidDynamic = !forceAssets && dynamicMeta != null && !validDynamic
    if (invalidDynamic && dynamicMeta != null) {
      recordCertificateFailure(context, dynamicMeta, "invalid_file")
    }
    val useDynamic = !forceAssets && validDynamic
      && (dynamicMeta?.optInt("certVersion", 0) ?: 0) > ASSETS_CERT_VERSION
    debugLog(context, "MSA initialization attempt=$initAttempts, certificateSource=${if (useDynamic) "dynamic" else "embedded"}, version=${if (useDynamic) dynamicMeta?.optInt("certVersion", 0) else ASSETS_CERT_VERSION}")
    val dynamicPem = if (useDynamic) runCatching { File(certificateDirectory(context), CERT_FILE).readText() }.getOrNull() else null
    val assetsPem = runCatching {
      context.assets.open(ASSETS_CERT_FILE).bufferedReader(Charsets.UTF_8).use { it.readText() }
    }.getOrElse {
      debugLog(context, "Failed to read embedded OAID certificate: ${it.javaClass.simpleName}")
      finishInitialization("")
      return
    }

    val dynamicReady = dynamicPem?.let { initializeCertificate(context, it, "Dynamic") } ?: false
    var certReady = dynamicReady
    if (!certReady) {
      if (useDynamic && dynamicMeta != null) {
        debugLog(context, "Dynamic certificate initialization failed; trying embedded certificate")
        recordCertificateFailure(context, dynamicMeta, "init_cert_failed")
      }
      certReady = initializeCertificate(context, assetsPem, "Embedded")
    }
    if (!certReady) {
      debugLog(context, "All available certificates failed InitCert; stopping initialization without retry")
      recordStatus(context, "failure", "embedded", ASSETS_CERT_VERSION, "certificate_init_failed", false)
      finishInitialization("")
      return
    }
    if (!useDynamic && !invalidDynamic && !forceAssets) recordStatus(context, "success", "assets", ASSETS_CERT_VERSION, "", false)
    else if (dynamicReady) recordStatus(context, "success", "dynamic", dynamicMeta?.optInt("certVersion", 0) ?: 0, "", false)

    try {
      MdidSdkHelper.InitSdk(context, false, object : IIdentifierListener {
        override fun onSupport(idSupplier: IdSupplier?) {
          val oaid = try {
            idSupplier?.getOAID().orEmpty()
          } catch (error: Exception) {
            debugError(context, "Exception while reading OAID from MSA SDK", error)
            ""
          }
          if (oaid.isNotBlank()) {
            debugLog(context, "MSA SDK initialized and returned OAID")
            finishInitialization(oaid)
          } else {
            recordStatus(context, "failure", "sdk", if (useDynamic) dynamicMeta?.optInt("certVersion", 0) ?: 0 else ASSETS_CERT_VERSION, "oaid_unavailable", false)
            retryOrFinish(context, "MSA SDK returned an empty OAID", forceAssets = useDynamic)
          }
        }
      })
      handler.postDelayed({
        if (!initialized && initAttempts < 2) {
          recordStatus(context, "failure", "sdk", if (useDynamic) dynamicMeta?.optInt("certVersion", 0) ?: 0 else ASSETS_CERT_VERSION, "callback_timeout", false)
          debugLog(context, "MSA SDK callback timed out; retrying")
          initializeSdk(context, forceAssets || useDynamic)
        } else if (!initialized) {
          recordStatus(context, "failure", "sdk", if (useDynamic) dynamicMeta?.optInt("certVersion", 0) ?: 0 else ASSETS_CERT_VERSION, "callback_timeout", false)
          debugLog(context, "MSA SDK callback timed out; stopping initialization")
          finishInitialization("")
        }
      }, 8_000L)
    } catch (error: Exception) {
      retryOrFinish(context, "MSA SDK initialization exception", error)
    } catch (error: LinkageError) {
      retryOrFinish(context, "MSA SDK linkage error", error)
    }
  }

  private fun retryOrFinish(
    context: Context,
    reason: String,
    error: Throwable? = null,
    forceAssets: Boolean = false,
  ) {
    debugLog(context, "$reason${error?.let { ": ${it.javaClass.simpleName}: ${it.message}" } ?: ""}; ${if (initAttempts < 2) "retrying" else "stopping initialization"}")
    if (error != null) debugError(context, reason, error)
    if (initAttempts < 2) {
      handler.postDelayed({ initializeSdk(context, forceAssets) }, 500L)
    } else {
      finishInitialization("")
    }
  }

  private fun initializeCertificate(context: Context, pem: String, source: String): Boolean {
    return try {
      val initialized = MdidSdkHelper.InitCert(context, pem)
      debugLog(context, "$source certificate InitCert returned=$initialized")
      initialized
    } catch (error: Exception) {
      debugError(context, "$source certificate InitCert threw an exception", error)
      false
    } catch (error: LinkageError) {
      debugError(context, "$source certificate InitCert linkage error", error)
      false
    }
  }

  private fun debugError(context: Context, message: String, error: Throwable) {
    if (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) {
      Log.e(TAG, "$message: ${error.javaClass.name}: ${error.message}", error)
    }
  }

  @Synchronized
  private fun finishInitialization(oaid: String) {
    // 并发回调或超时任务不得用空结果覆盖已经获取到的真实 OAID。
    if (oaid.isBlank() && currentOaid.isNotBlank()) return
    currentOaid = oaid
    initialized = true
    initStarted.set(true)
    waiters.forEach { waiter ->
      if (waiters.remove(waiter)) waiter(oaid)
    }
  }

  private fun certificateDirectory(context: Context): File = File(context.filesDir, CERT_DIRECTORY).apply { mkdirs() }

  private fun readMeta(context: Context): JSONObject? = runCatching {
    val file = File(certificateDirectory(context), META_FILE)
    if (file.exists()) JSONObject(file.readText()) else null
  }.getOrNull()

  private fun isLocalCertificateValid(context: Context): Boolean {
    val metadata = readMeta(context) ?: return false
    if (metadata.optString("applicationId") != context.packageName) return false
    if (metadata.optInt("certVersion", 0) <= ASSETS_CERT_VERSION) return false
    val cert = File(certificateDirectory(context), CERT_FILE)
    if (!cert.isFile) return false
    val recordedMd5 = metadata.optString("md5")
    return recordedMd5.matches(Regex("(?i)^[a-f0-9]{32}$")) && runCatching { fileMd5(cert).equals(recordedMd5, ignoreCase = true) }.getOrDefault(false)
  }

  @Synchronized
  fun clearCertificate(context: Context, expectedVersion: Int, expectedMd5: String): Boolean {
    recoverCertificateFiles(context)
    val meta = readMeta(context)
    if (meta == null && expectedVersion != 0) {
      val prefs = context.getSharedPreferences(STATE_PREFS, Context.MODE_PRIVATE)
      if (prefs.getInt("failedVersion", 0) == expectedVersion &&
        (prefs.getString("failedMd5", "") ?: "").equals(expectedMd5, ignoreCase = true)) {
        clearFailureState(context)
        return true
      }
    }
    if ((meta?.optInt("certVersion", 0) ?: 0) != expectedVersion ||
      !(meta?.optString("md5", "") ?: "").equals(expectedMd5, ignoreCase = true)) return false
    val directory = certificateDirectory(context)
    val cert = File(directory, CERT_FILE)
    val metadata = File(directory, META_FILE)
    val cleared = (!cert.exists() || cert.delete()) && (!metadata.exists() || metadata.delete())
    if (cleared) clearFailureState(context)
    return cleared
  }

  private fun clearFailureState(context: Context) {
    val prefs = context.getSharedPreferences(STATE_PREFS, Context.MODE_PRIVATE)
    val edit = prefs.edit().remove("failedVersion").remove("failedMd5")
    if (prefs.getString("status", "") == "failure") {
      edit.remove("status").remove("source").remove("version").remove("reason").remove("cleared")
    }
    edit.apply()
  }

  private fun recordCertificateFailure(context: Context, meta: JSONObject, reason: String) {
    val version = meta.optInt("certVersion", 0)
    val md5 = meta.optString("md5", "")
    val cleared = clearCertificate(context, version, md5)
    context.getSharedPreferences(STATE_PREFS, Context.MODE_PRIVATE).edit()
      .putInt("failedVersion", version).putString("failedMd5", md5).commit()
    recordStatus(context, "failure", "dynamic", version, reason, cleared)
  }

  private fun recordStatus(context: Context, status: String, source: String, version: Int, reason: String, cleared: Boolean) {
    context.getSharedPreferences(STATE_PREFS, Context.MODE_PRIVATE).edit()
      .putString("status", status).putString("source", source).putInt("version", version)
      .putString("reason", reason).putBoolean("cleared", cleared).commit()
    runCatching { onCertificateStatus?.invoke(mapOf("status" to status, "source" to source,
      "version" to version, "reason" to reason, "cleared" to cleared)) }
  }

  private fun fileMd5(file: File): String {
    val digest = MessageDigest.getInstance("MD5")
    file.inputStream().use { input ->
      val buffer = ByteArray(64 * 1024)
      while (true) {
        val length = input.read(buffer)
        if (length < 0) break
        digest.update(buffer, 0, length)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  private fun replaceCertificateFiles(context: Context, tempCert: File, tempMeta: File) {
    val directory = certificateDirectory(context)
    val cert = File(directory, CERT_FILE)
    val meta = File(directory, META_FILE)
    val backupCert = File(directory, "$CERT_FILE.bak")
    val backupMeta = File(directory, "$META_FILE.bak")
    backupCert.delete()
    backupMeta.delete()
    val marker = File(directory, TRANSACTION_FILE)
    val pendingMarker = File(directory, "$TRANSACTION_FILE.tmp")
    FileOutputStream(pendingMarker).use { output ->
      output.write(JSONObject().put("hadCert", cert.exists()).put("hadMeta", meta.exists()).toString().toByteArray())
      output.fd.sync()
    }
    if (!pendingMarker.renameTo(marker)) throw IllegalStateException("创建证书安装标记失败")
    if (cert.exists() && !cert.renameTo(backupCert)) throw IllegalStateException("备份旧证书失败")
    if (meta.exists() && !meta.renameTo(backupMeta)) {
      throw IllegalStateException("备份旧证书信息失败")
    }
    if (!tempCert.renameTo(cert)) {
      throw IllegalStateException("保存证书文件失败")
    }
    if (!tempMeta.renameTo(meta)) {
      throw IllegalStateException("保存证书信息失败")
    }
    if (!marker.delete()) throw IllegalStateException("提交证书安装失败")
    backupCert.delete()
    backupMeta.delete()
  }

  private fun recoverCertificateFiles(context: Context) {
    val directory = certificateDirectory(context)
    val marker = File(directory, TRANSACTION_FILE)
    if (!marker.exists()) return
    val state = runCatching { JSONObject(marker.readText()) }.getOrNull()
      ?: throw IllegalStateException("证书安装恢复信息无效")
    fun restore(name: String, existed: Boolean) {
      val file = File(directory, name)
      val backup = File(directory, "$name.bak")
      if (backup.exists()) {
        if (file.exists() && !file.delete()) throw IllegalStateException("清理未完成证书失败")
        if (!backup.renameTo(file)) throw IllegalStateException("恢复证书失败")
      } else if (!existed && file.exists() && !file.delete()) {
        throw IllegalStateException("清理未完成证书失败")
      }
    }
    restore(CERT_FILE, state.optBoolean("hadCert"))
    restore(META_FILE, state.optBoolean("hadMeta"))
    if (!marker.delete()) throw IllegalStateException("清理恢复标记失败")
  }
}
