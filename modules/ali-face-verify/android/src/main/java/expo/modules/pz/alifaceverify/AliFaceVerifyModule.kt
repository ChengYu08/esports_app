package expo.modules.pz.alifaceverify

import android.util.Log
import com.alipay.face.api.ZIMCallback
import com.alipay.face.api.ZIMFacade
import com.alipay.face.api.ZIMFacadeBuilder
import com.alipay.face.api.ZIMResponse
import com.dtf.face.api.IDTResponseCode
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * 阿里云金融级实人认证（ZIM）封装。
 * 必须真机运行（SDK 不支持模拟器）；install 必须在用户同意隐私政策后调用。
 */
class AliFaceVerifyModule : Module() {
  companion object {
    private const val TAG = "AliFaceVerify"
    // SDK 2.3.54 将该 key 做成实例字段而非 static，无法 ZIMFacade.XXX 静态引用，故内联字面量。
    private const val EXT_PARAMS_KEY_LANGUAGE = "ext_params_key_languageFromApp"
  }

  // install 是否已成功执行（幂等标记）；主线程写、协程 IO 线程读，需保证可见性
  @Volatile
  private var installed = false
  // 单飞守卫：同一时刻只允许一个刷脸流程等待回调，且保证 promise 只结算一次；
  // SDK 回调在非主线程触发，需保证可见性
  @Volatile
  private var pendingVerify: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("AliFaceVerify")

    // 初始化 SDK。官方文档约定直接调用、不处理返回值（内部走 DTFacade.init，返回码无成败语义）；
    // 仅当异常时 resolve(false)。返回码仅记日志供排查。
    AsyncFunction("install") { promise: Promise ->
      val context = appContext.reactContext?.applicationContext
      if (context == null) {
        Log.e(TAG, "install 失败：React context 不可用")
        promise.resolve(false)
        return@AsyncFunction
      }
      val ok = try {
        val code = ZIMFacade.install(context)
        if (code != IDTResponseCode.ZIM_INIT_RESPONSE_SUCCESS) {
          Log.w(TAG, "install 返回码 code=$code（文档未约定返回码语义，仅记录）")
        }
        true
      } catch (error: Throwable) {
        Log.e(TAG, "install 异常", error)
        false
      }
      installed = ok
      promise.resolve(ok)
    }.runOnQueue(Queues.MAIN)

    // 获取设备指纹（MetaInfo），JS 拿去给服务端调 InitFaceVerify 换 certifyId。
    // 漏调 install 属编码错误，显式抛出便于定位。
    // `{ ->` 显式声明无参，避免与 Coroutine(suspend (P0) -> R) 重载歧义。
    AsyncFunction("getMetaInfo") Coroutine { ->
      if (!installed) {
        throw CodedException("NOT_INSTALLED", "请先在隐私同意后调用 install()", null)
      }
      val context = appContext.reactContext?.applicationContext
        ?: throw CodedException("ERR_MISSING_CONTEXT", "React context 不可用", null)
      withContext(Dispatchers.IO) {
        try {
          ZIMFacade.getMetaInfos(context)
        } catch (error: Throwable) {
          Log.e(TAG, "getMetaInfos 异常", error)
          throw error
        }
      }
    }

    // 拉起刷脸。认证失败/取消都是正常业务结果，统一 resolve 结果对象，不 reject。
    // certifyId 一次性：无论结果如何，重试必须由服务端重新下发新 certifyId。
    AsyncFunction("verifyFace") { certifyId: String, options: Map<String, Any?>?, promise: Promise ->
      if (certifyId.isBlank()) {
        promise.resolve(failure("INVALID_PARAM", "certifyId 缺失"))
        return@AsyncFunction
      }
      if (pendingVerify != null) {
        promise.resolve(failure("BUSY", "人脸认证正在进行中"))
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.resolve(failure("NO_ACTIVITY", "请在前台页面发起人脸认证"))
        return@AsyncFunction
      }
      pendingVerify = promise
      try {
        ZIMFacadeBuilder.create(activity).verify(
          certifyId,
          false,
          buildExtParams(options),
          ZIMCallback { response ->
            // 返回 false：不使用 SDK 内置结果弹框，结果交给 JS 侧渲染
            val pending = pendingVerify ?: return@ZIMCallback false
            pendingVerify = null
            pending.resolve(toResult(response))
            false
          },
        )
      } catch (error: Throwable) {
        Log.e(TAG, "verifyFace 拉起异常", error)
        pendingVerify = null
        promise.resolve(failure("ERROR", "人脸认证拉起失败，请重试"))
      }
    }.runOnQueue(Queues.MAIN)
  }

  private fun toResult(response: ZIMResponse?): Map<String, Any?> {
    val code = response?.code ?: -1
    return mapOf(
      "code" to code,
      "success" to (code == IDTResponseCode.ZIM_RESPONSE_SUCCESS),
      "reason" to (response?.reason ?: ""),
      "videoFilePath" to response?.videoFilePath,
    )
  }

  private fun failure(failCode: String, message: String): Map<String, Any?> = mapOf(
    "code" to -1,
    "success" to false,
    "failCode" to failCode,
    "reason" to message,
    "videoFilePath" to null,
  )

  /** extParams 白名单过滤：仅透传已知 key，其余丢弃。 */
  private fun buildExtParams(options: Map<String, Any?>?): HashMap<String, String> {
    val extParams = HashMap<String, String>()
    if (options == null) {
      extParams[ZIMFacade.ZIM_EXT_PARAMS_KEY_SCREEN_ORIENTATION] = ZIMFacade.ZIM_EXT_PARAMS_VAL_SCREEN_PORT
      return extParams
    }
    (options["useVideo"] as? Boolean)?.let {
      extParams[ZIMFacade.ZIM_EXT_PARAMS_KEY_USE_VIDEO] = if (it) {
        ZIMFacade.ZIM_EXT_PARAMS_VAL_USE_VIDEO_TRUE
      } else {
        ZIMFacade.ZIM_EXT_PARAMS_VAL_USE_VIDEO_FALSE
      }
    }
    (options["language"] as? String)?.takeIf { it.isNotBlank() }?.let {
      extParams[EXT_PARAMS_KEY_LANGUAGE] = it
    }
    when (options["faceCircleSize"]) {
      "S" -> extParams[ZIMFacade.ZIM_EXT_PARAMS_KEY_FACE_CIRCLE_SIZE] = ZIMFacade.ZIM_EXT_PARAMS_VAL_FACE_CIRCLE_SIZE_S
      "L" -> extParams[ZIMFacade.ZIM_EXT_PARAMS_KEY_FACE_CIRCLE_SIZE] = ZIMFacade.ZIM_EXT_PARAMS_VAL_FACE_CIRCLE_SIZE_L
      else -> extParams[ZIMFacade.ZIM_EXT_PARAMS_KEY_FACE_CIRCLE_SIZE] = ZIMFacade.ZIM_EXT_PARAMS_VAL_FACE_CIRCLE_SIZE_M
    }
    extParams[ZIMFacade.ZIM_EXT_PARAMS_KEY_SCREEN_ORIENTATION] = if (options["screenOrientation"] == "landscape") {
      ZIMFacade.ZIM_EXT_PARAMS_VAL_SCREEN_LAND
    } else {
      ZIMFacade.ZIM_EXT_PARAMS_VAL_SCREEN_PORT
    }
    return extParams
  }
}
