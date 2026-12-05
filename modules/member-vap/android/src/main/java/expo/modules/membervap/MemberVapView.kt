package expo.modules.membervap

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import com.tencent.qgame.animplayer.AnimConfig
import com.tencent.qgame.animplayer.AnimView
import com.tencent.qgame.animplayer.inter.IAnimListener
import com.tencent.qgame.animplayer.util.ScaleType
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File

class MemberVapView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true

  private val onLoad by EventDispatcher()
  private val onFinish by EventDispatcher()
  private val onError by EventDispatcher()
  private val mainHandler = Handler(Looper.getMainLooper())
  private var session: Playback? = null
  private var requested: PlaybackRequest? = null
  private var disposed = false

  var source: String? = null
  var mode = "fit"
  var loops = 0

  private data class PlaybackRequest(val source: String, val mode: String, val loops: Int)

  private class Playback(val player: AnimView) {
    var firstFrame = false
    var startTimeout: Runnable? = null
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    updatePlayback()
  }

  override fun onSizeChanged(width: Int, height: Int, oldWidth: Int, oldHeight: Int) {
    super.onSizeChanged(width, height, oldWidth, oldHeight)
    if (width > 0 && height > 0 && requested == null && source != null) {
      post { updatePlayback() }
    }
  }

  override fun onDetachedFromWindow() {
    stopPlayback()
    requested = null
    super.onDetachedFromWindow()
  }

  fun dispose() {
    disposed = true
    stopPlayback()
    requested = null
  }

  fun updatePlayback() {
    if (disposed || !isAttachedToWindow || width <= 0 || height <= 0) {
      return
    }
    val request = source?.takeIf { it.isNotBlank() }?.let { PlaybackRequest(it, mode, loops) }
    if (request == requested) {
      return
    }
    stopPlayback()
    requested = request
    if (request == null) {
      return
    }

    val uri = Uri.parse(request.source)
    val file = uri.path?.takeIf { uri.scheme == "file" }?.let(::File)
    if (file == null || !file.isFile) {
      onError(mapOf("message" to "VAP 本地文件不存在"))
      return
    }

    val player = AnimView(context).apply {
      setMute(true)
      setLoop(if (request.loops == 0) -1 else request.loops)
      setScaleType(if (request.mode == "fit") ScaleType.FIT_CENTER else ScaleType.FIT_XY)
      if (request.mode == "nineSlice") {
        nineSliceVerticalEdgesPx = 48f * resources.displayMetrics.density
      }
    }
    val playback = Playback(player)
    session = playback
    player.setAnimListener(playbackListener(playback))
    val timeout = Runnable {
      if (session === playback && !playback.firstFrame) {
        failPlayback("VAP 首帧渲染超时")
      }
    }
    playback.startTimeout = timeout
    mainHandler.postDelayed(timeout, 15_000)
    addView(player, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    player.startPlay(file)
  }

  private fun playbackListener(playback: Playback) = object : IAnimListener {
    override fun onVideoStart() = Unit

    override fun onVideoRender(frameIndex: Int, config: AnimConfig?) = Unit

    override fun onFirstFramePresented(config: AnimConfig) {
      mainHandler.post {
        if (session === playback && !playback.firstFrame) {
          playback.firstFrame = true
          playback.startTimeout?.let(mainHandler::removeCallbacks)
          playback.startTimeout = null
          onLoad(mapOf("width" to config.width, "height" to config.height))
        }
      }
    }

    override fun onVideoComplete() {
      mainHandler.post {
        if (session === playback) {
          if (playback.firstFrame) {
            stopPlayback()
            onFinish(emptyMap<String, Any>())
          } else {
            failPlayback("VAP 未渲染任何视频帧")
          }
        }
      }
    }

    override fun onVideoDestroy() = Unit

    override fun onFailed(errorType: Int, errorMsg: String?) {
      mainHandler.post {
        if (session === playback) {
          failPlayback(errorMsg ?: "VAP 播放失败（$errorType）")
        }
      }
    }
  }

  private fun failPlayback(message: String) {
    stopPlayback()
    onError(mapOf("message" to message))
  }

  private fun stopPlayback() {
    val playback = session ?: return
    session = null
    playback.startTimeout?.let(mainHandler::removeCallbacks)
    playback.player.setAnimListener(null)
    playback.player.stopPlay()
    removeView(playback.player)
  }
}
