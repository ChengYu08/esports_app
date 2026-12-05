  var sourceGeneration: Int = 0

  var nineSliceEnabled: Boolean = false
    set(value) {
      field = value
      if (!value) {
        releaseNineSliceBitmap()
      }
      invalidate()
    }

  private var nineSliceBitmap: Bitmap? = null
  private val nineSlicePaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)

  override fun onDraw(canvas: Canvas) {
    val svga = drawable as? SVGADrawable
    if (!nineSliceEnabled || svga == null || width <= 0 || height <= 0) {
      super.onDraw(canvas)
      return
    }
    val videoSize = svga.videoItem.videoSize
    if (videoSize.width <= 0 || videoSize.height <= 0) {
      super.onDraw(canvas)
      return
    }
    val scale = minOf(1.0, 512.0 / maxOf(videoSize.width, videoSize.height))
    val sourceWidth = maxOf(1, (videoSize.width * scale).roundToInt())
    val sourceHeight = maxOf(1, (videoSize.height * scale).roundToInt())
    var bitmap = nineSliceBitmap
    if (bitmap == null || bitmap.width != sourceWidth || bitmap.height != sourceHeight) {
      releaseNineSliceBitmap()
      bitmap = Bitmap.createBitmap(sourceWidth, sourceHeight, Bitmap.Config.ARGB_8888)
      nineSliceBitmap = bitmap
    }
    bitmap.eraseColor(Color.TRANSPARENT)
    svga.draw(Canvas(bitmap))

    val density = resources.displayMetrics.density
    val baseHeight = 48f * density / (.42f + 1f - .625f)
    val baseWidth = baseHeight * sourceWidth / sourceHeight
    val scaleFactor = minOf(1f, width / (baseWidth * (.41f + 1f - .62f)), height / (48f * density))
    val xs = floatArrayOf(0f, baseWidth * .41f * scaleFactor, width - baseWidth * .38f * scaleFactor, width.toFloat())
    val ys = floatArrayOf(0f, baseHeight * .42f * scaleFactor, height - baseHeight * .375f * scaleFactor, height.toFloat())
    val sourceXs = intArrayOf(0, (sourceWidth * .41f).roundToInt(), (sourceWidth * .62f).roundToInt(), sourceWidth)
    val sourceYs = intArrayOf(0, (sourceHeight * .42f).roundToInt(), (sourceHeight * .625f).roundToInt(), sourceHeight)
    for (row in 0..2) {
      for (column in 0..2) {
        val source = Rect(sourceXs[column], sourceYs[row], sourceXs[column + 1], sourceYs[row + 1])
        val destination = RectF(xs[column], ys[row], xs[column + 1], ys[row + 1])
        if (!source.isEmpty && !destination.isEmpty) {
          canvas.drawBitmap(bitmap, source, destination, nineSlicePaint)
        }
      }
    }
  }

  private fun releaseNineSliceBitmap() {
    // 硬件渲染线程可能仍持有上一帧，交由系统回收避免提前释放。
    nineSliceBitmap = null
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    // 页面返回时原生视图可能重新挂载，自动播放的头像框需要恢复。
    post {
      if (isAttachedToWindow && autoPlay && !clearsAfterStop && drawable is SVGADrawable) {
        startAnimationSafely()
      }
    }
  }

  override fun onDetachedFromWindow() {
    releaseNineSliceBitmap()
    super.onDetachedFromWindow()
  }

