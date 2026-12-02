package expo.modules.carrier.auth

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.TextPaint
import android.text.method.LinkMovementMethod
import android.text.style.ClickableSpan
import android.text.style.ForegroundColorSpan
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import com.mobile.auth.gatewayauth.PhoneNumberAuthHelper

internal class CarrierAuthPrivacyDialog(private val helper: PhoneNumberAuthHelper) {
  private var dialog: AlertDialog? = null

  fun dismiss() {
    dialog?.dismiss()
    dialog = null
  }

  // 运营商协议落地页：SDK 授权页内点击《运营商协议》跳的就是这些官方地址，
  // 弹窗正文里的链接保持与授权页一致
  private fun carrierProtocolUrl(): String {
    return when (helper.getCurrentCarrierName()) {
      "中国电信" -> "https://e.189.cn/agreement/scope.do?masked=false"
      "中国联通" -> "https://opencloud.wostore.cn/auth/protocol/2a6d4e351f6a41d7a0adcbfcd4b0f11f/loginAuth.html"
      else -> "https://wap.cmpassport.com/resources/html/contract.html" // 中国移动/兜底
    }
  }

  // 用 App 内共用 WebView（Expo Router /web-view）打开协议，避免跳外部浏览器
  private fun openProtocol(activity: Activity, url: String, title: String) {
    try {
      val link = Uri.parse("esportsapp://web-view")
        .buildUpon()
        .appendQueryParameter("url", url)
        .appendQueryParameter("title", title)
        .build()
      activity.startActivity(Intent(Intent.ACTION_VIEW, link))
    } catch (error: Exception) {
      Log.w(CarrierAuthConfiguration.TAG, "[DEBUG-QUICK-LOGIN] failed to open protocol url", error)
    }
  }

  // 未勾选协议时点「一键登录」弹出的双按钮协议弹窗（Figma 211:119294：宽 295、圆角 12、遮罩 60%）
  fun show(activity: Activity) {
    if (dialog?.isShowing == true || activity.isFinishing || activity.isDestroyed) {
      return
    }
    // Figma 色板
    val gray11 = Color.rgb(51, 51, 51)    // #333333 标题/不同意文字
    val gray10 = Color.rgb(102, 102, 102) // #666666 正文
    val borderColor = Color.rgb(235, 235, 235) // #EBEBEB 不同意描边
    val brandPrimary = Color.rgb(254, 31, 76)  // #FE1F4C 同意按钮
    val linkBlue = Color.rgb(27, 106, 224)      // #1B6AE0 协议链接

    val title = TextView(activity).apply {
      text = "阅读并同意以下协议"
      textSize = 16f
      setTextColor(gray11)
      typeface = Typeface.defaultFromStyle(Typeface.BOLD)
      gravity = Gravity.CENTER
    }

    // 正文：三个协议名都是蓝色可点击链接，与授权页底部协议栏一致
    val preText = "已阅读并同意"
    val operatorName = "《运营商协议》"
    val userName = "《用户协议》"
    val privacyName = "《隐私政策》"
    val sufText = "，未注册用户在登录成功后自动创建账号(未满18周岁用户禁止注册使用)"
    val links = mapOf(
      operatorName to carrierProtocolUrl(),
      userName to CarrierAuthConfiguration.USER_AGREEMENT_URL,
      privacyName to CarrierAuthConfiguration.PRIVACY_POLICY_URL,
    )
    val titles = mapOf(
      operatorName to "运营商协议",
      userName to "用户协议",
      privacyName to "隐私政策",
    )
    val content = SpannableStringBuilder().apply {
      append(preText)
      for ((name, url) in links) {
        val start = length
        append(name)
        setSpan(
          object : ClickableSpan() {
            override fun onClick(widget: View) {
              openProtocol(activity, url, titles[name] ?: "协议")
            }

            // 去掉链接默认下划线，只保留蓝色文字
            override fun updateDrawState(ds: TextPaint) {
              ds.isUnderlineText = false
            }
          },
          start,
          length,
          Spanned.SPAN_EXCLUSIVE_EXCLUSIVE,
        )
        setSpan(ForegroundColorSpan(linkBlue), start, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
      }
      append(sufText)
    }
    val contentView = TextView(activity).apply {
      text = content
      textSize = 14f
      setTextColor(gray10)
      gravity = Gravity.CENTER
      movementMethod = LinkMovementMethod.getInstance()
      highlightColor = Color.TRANSPARENT
      setLineSpacing(dp(activity, 6f).toFloat(), 1f)
    }

    // 按钮 Middle-36：高 36、圆角 8；不同意 hug 宽 + 1px #EBEBEB 描边，同意协议并继续 fill 品牌红
    val disagree = TextView(activity).apply {
      text = "不同意"
      textSize = 14f
      setTextColor(gray11)
      typeface = Typeface.defaultFromStyle(Typeface.BOLD)
      gravity = Gravity.CENTER
      setPadding(dp(activity, 16f), dp(activity, 8f), dp(activity, 16f), dp(activity, 8f))
      background = GradientDrawable().apply {
        setColor(Color.WHITE)
        setStroke(1, borderColor)
        cornerRadius = dp(activity, 8f).toFloat()
      }
    }
    val agree = TextView(activity).apply {
      text = "同意协议并继续"
      textSize = 14f
      setTextColor(Color.WHITE)
      typeface = Typeface.defaultFromStyle(Typeface.BOLD)
      gravity = Gravity.CENTER
      background = GradientDrawable().apply {
        setColor(brandPrimary)
        cornerRadius = dp(activity, 8f).toFloat()
      }
    }
    // 按钮组：左右 16、下 16、两按钮间距 12
    val buttonRow = LinearLayout(activity).apply {
      orientation = LinearLayout.HORIZONTAL
      addView(
        disagree,
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(activity, 36f)),
      )
      addView(
        agree,
        LinearLayout.LayoutParams(0, dp(activity, 36f), 1f).apply {
          marginStart = dp(activity, 12f)
        },
      )
    }
    // 内容区：四周 16，标题-正文间距 12，正文-按钮间距 4
    val root = LinearLayout(activity).apply {
      orientation = LinearLayout.VERTICAL
      background = GradientDrawable().apply {
        setColor(Color.WHITE)
        cornerRadius = dp(activity, 12f).toFloat()
      }
      setPadding(dp(activity, 16f), dp(activity, 16f), dp(activity, 16f), 0)
      addView(title)
      addView(
        contentView,
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
          topMargin = dp(activity, 12f)
        },
      )
      addView(
        buttonRow,
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
          topMargin = dp(activity, 4f)
          bottomMargin = dp(activity, 16f)
        },
      )
    }

    val dialog = AlertDialog.Builder(activity).setView(root).create()
    dialog.setCanceledOnTouchOutside(true)
    disagree.setOnClickListener { dialog.dismiss() }
    agree.setOnClickListener {
      // 勾选协议后自动触发登录，用户无需再点一次「一键登录」
      helper.setProtocolChecked(true)
      dialog.dismiss()
      performLoginButtonClick(activity)
    }
    this.dialog = dialog
    dialog.setOnDismissListener {
      if (this.dialog === dialog) {
        this.dialog = null
      }
    }
    dialog.show()
    dialog.window?.apply {
      setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
      // AlertDialog 默认遮罩即 60%，与设计稿一致
      setLayout(dp(activity, 295f), ViewGroup.LayoutParams.WRAP_CONTENT)
    }
  }

  // 同意协议后模拟点击 SDK 授权页的「一键登录」按钮，走 SDK 原生取号流程
  private fun performLoginButtonClick(activity: Activity) {
    val decor = activity.window?.decorView ?: return
    decor.post {
      try {
        val loginTV = reflectAuthPageView(activity, "mLoginTV")
        val loginRL = reflectAuthPageView(activity, "mLoginRL")
        val target = listOfNotNull(loginTV, loginRL).firstOrNull { it.hasOnClickListeners() }
        if (target == null) {
          Log.w(CarrierAuthConfiguration.TAG, "[DEBUG-QUICK-LOGIN] login button not found on auth page")
          return@post
        }
        target.performClick()
      } catch (error: Exception) {
        Log.w(CarrierAuthConfiguration.TAG, "[DEBUG-QUICK-LOGIN] failed to auto trigger login", error)
      }
    }
  }

  // 反射读取 LoginAuthActivity 的私有 View 字段
  private fun reflectAuthPageView(activity: Activity, fieldName: String): View? {
    return try {
      val field = activity.javaClass.getDeclaredField(fieldName)
      field.isAccessible = true
      field.get(activity) as? View
    } catch (_: Exception) {
      null
    }
  }

}
