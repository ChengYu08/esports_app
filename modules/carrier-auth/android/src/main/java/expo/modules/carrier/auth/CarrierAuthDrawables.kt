package expo.modules.carrier.auth

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.drawable.BitmapDrawable

internal object CarrierAuthDrawables {
  /// 页面背景：白底 + 顶部 208/375 比例装饰图 + 从 196dp 起的白色圆角卡片。
  /// 合成一张位图交给 SDK，避免多个自绘 View 与 SDK 控件的层级问题。
  fun makePageBackgroundDrawable(context: Context): BitmapDrawable {
    val metrics = context.resources.displayMetrics
    val width = metrics.widthPixels
    val height = metrics.heightPixels
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawColor(Color.WHITE)

    val source = BitmapFactory.decodeResource(context.resources, R.drawable.carrier_auth_top_bg)
    val topHeight = (width * 208f / 375f).toInt()
    val scaled = Bitmap.createScaledBitmap(source, width, topHeight, true)
    canvas.drawBitmap(scaled, 0f, 0f, null)

    // 白色卡片：顶部两个 12dp 圆角，盖住装饰图底部与内容的分界
    val radius = dp(context, 12f).toFloat()
    val cardTop = dp(context, 196f).toFloat()
    val cardRect = RectF(0f, cardTop, width.toFloat(), height.toFloat())
    val cardPath = Path().apply {
      addRoundRect(
        cardRect,
        floatArrayOf(radius, radius, radius, radius, 0f, 0f, 0f, 0f),
        Path.Direction.CW,
      )
    }
    canvas.drawPath(cardPath, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE })

    return BitmapDrawable(context.resources, bitmap)
  }

  /// 16dp 勾选框：未勾选 #CCCCCC 空心圆，勾选 #FE1F4C 实底 + 白色对勾，与设计稿 Small-16 一致。
  fun makeCheckboxDrawable(context: Context, checked: Boolean): BitmapDrawable {
    val size = dp(context, 16f)
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val inset = dp(context, 1f).toFloat()
    val circle = RectF(inset, inset, size - inset, size - inset)
    if (checked) {
      canvas.drawOval(
        circle,
        Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(254, 31, 76) },
      )
      val check = Path().apply {
        moveTo(size * 0.28f, size * 0.53f)
        lineTo(size * 0.44f, size * 0.69f)
        lineTo(size * 0.74f, size * 0.33f)
      }
      canvas.drawPath(
        check,
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.WHITE
          style = Paint.Style.STROKE
          strokeWidth = dp(context, 1.6f).toFloat()
          strokeCap = Paint.Cap.ROUND
          strokeJoin = Paint.Join.ROUND
        },
      )
    } else {
      canvas.drawOval(
        circle,
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.rgb(204, 204, 204)
          style = Paint.Style.STROKE
          strokeWidth = dp(context, 1f).toFloat()
        },
      )
    }
    return BitmapDrawable(context.resources, bitmap)
  }

  /// 24×24 黑色左箭头 Drawable，与二级页面 ChevronLeft24Regular 视觉一致。
  fun makeBackArrowDrawable(context: Context, color: Int): BitmapDrawable {
    val density = context.resources.displayMetrics.density
    val size = (24f * density).toInt().coerceAtLeast(24)
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val stroke = 1.75f * density
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      this.color = color
      style = Paint.Style.STROKE
      strokeWidth = stroke
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
    }
    // 中心箭头朝左：M15.5 4.5 L8 12 L15.5 19.5（24 视口坐标）
    val scale = size / 24f
    val path = Path().apply {
      moveTo(15.5f * scale, 4.5f * scale)
      lineTo(8f * scale, 12f * scale)
      lineTo(15.5f * scale, 19.5f * scale)
    }
    canvas.drawPath(path, paint)
    val resources = context.resources
    return BitmapDrawable(resources, bitmap)
  }

}
