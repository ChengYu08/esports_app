package expo.modules.carrier.auth

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RelativeLayout
import android.widget.TextView
import com.mobile.auth.gatewayauth.AuthRegisterViewConfig
import com.mobile.auth.gatewayauth.AuthUIConfig
import com.mobile.auth.gatewayauth.PhoneNumberAuthHelper

internal class CarrierAuthPage(private val helper: PhoneNumberAuthHelper) {
  // ---- Figma 授权页布局常量（375pt 宽设计稿，值为相对屏幕顶部的位置）----
  private val sloganScreenTopDp = 260
  private val numberScreenTopDp = 294
  private val loginBtnScreenTopDp = 388
  private val skipEntryScreenTopDp = 446
  private val authNavHeightDp = 44

  // SDK 的 offsetY 系列均相对导航栏底边，而设计稿位置相对屏幕顶部，
  // 需要运行时扣除状态栏高度做换算
  private fun statusBarHeightDp(context: Context): Int {
    val resources = context.resources
    val resourceId = resources.getIdentifier("status_bar_height", "dimen", "android")
    if (resourceId <= 0) {
      return 24
    }
    val px = resources.getDimensionPixelSize(resourceId)
    return (px / resources.displayMetrics.density).toInt()
  }

  fun configuration(activity: Activity): AuthUIConfig {
    val context: Context = activity
    val bodyTopDp = statusBarHeightDp(context) + authNavHeightDp
    // Figma 设计稿色板
    val brandPrimary = Color.rgb(254, 31, 76) // #FE1F4C
    val gray1 = Color.rgb(26, 26, 26)         // #1A1A1A
    val gray9 = Color.rgb(128, 128, 128)      // #808080
    val linkBlue = Color.rgb(27, 106, 224)    // #1B6AE0
    val carrier = helper.getCurrentCarrierName().orEmpty().ifBlank { "运营商" }

    // Figma 按钮：高 42、圆角 8、红 #FE1F4C，左右边距 32dp
    val loginButton = GradientDrawable().apply {
      setColor(brandPrimary)
      cornerRadius = dp(context, 8f).toFloat()
    }
    return AuthUIConfig.Builder()
      // 授权页进出不做动画：退出时 RN 侧会立即盖一层全屏加载遮罩，
      // SDK 默认的 Activity 转场动画会和遮罩淡入打架，看起来像闪回登录页。
      .setAuthPageActIn("android:activity/fade_in", "android:activity/fade_out")
      .setAuthPageActOut("android:activity/fade_in", "android:activity/fade_out")
      // 顶部装饰图需要延伸到状态栏下面，导航栏透明悬浮在图上
      .setNavHidden(false)
      .setNavColor(Color.TRANSPARENT)
      .setStatusBarColor(Color.TRANSPARENT)
      // setLightColor(true) 表示「浅色状态栏图标」，配浅底会让文字看不见。
      // 改为 setStatusBarUIFlag 强制深色图标（SYSTEM_UI_FLAG_LIGHT_STATUS_BAR）。
      .setLightColor(false)
      .setStatusBarUIFlag(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR)
      .setNavText("")
      .setNavTextColor(gray1)
      .setNavReturnImgDrawable(CarrierAuthDrawables.makeBackArrowDrawable(context, gray1))
      .setLogoHidden(true)
      .setPageBackgroundDrawable(CarrierAuthDrawables.makePageBackgroundDrawable(context))
      // 掩码手机号：MiSans Bold 32dp #1A1A1A（ttf 放 assets，SDK 从 assets 加载）
      .useNumberFontAndPath(true, "carrier_auth_number.ttf")
      .setNumberColor(gray1)
      .setNumberSizeDp(32)
      .setNumFieldOffsetY(numberScreenTopDp - bodyTopDp)
      // slogan「中国xx提供认证服务」
      .setSloganText("${carrier}提供认证服务")
      .setSloganTextColor(gray9)
      .setSloganTextSizeDp(14)
      .setSloganOffsetY(sloganScreenTopDp - bodyTopDp)
      // 一键登录主按钮
      .setLogBtnText("一键登录")
      .setLogBtnTextColor(Color.WHITE)
      .setLogBtnTextSizeDp(14)
      .setLogBtnHeight(42)
      .setLogBtnMarginLeftAndRight(32)
      .setLogBtnBackgroundDrawable(loginButton)
      .setLogBtnOffsetY(loginBtnScreenTopDp - bodyTopDp)
      // 「验证码或密码登录」切换按钮隐藏，入口改用自绘底部「用其它方式登录」圆形图标
      .setSwitchAccHidden(true)
      // 协议：默认未勾选（合规要求用户主动同意）
      .setPrivacyState(false)
      .setPrivacyBefore("已阅读并同意")
      .setPrivacyEnd("，未注册用户在登录成功后自动创建账号(未满18周岁用户禁止注册使用)")
      // 运营商协议是 SDK 内置占位符（点击会跳到对应运营商页面）
      .setVendorPrivacyPrefix("《运营商协议》")
      .setVendorPrivacySuffix("")
      .setAppPrivacyOne("《用户协议》", CarrierAuthConfiguration.USER_AGREEMENT_URL)
      .setAppPrivacyTwo("《隐私政策》", CarrierAuthConfiguration.PRIVACY_POLICY_URL)
      .setAppPrivacyColor(gray9, linkBlue)
      .setPrivacyTextSizeDp(12)
      .setPrivacyMargin(32)
      .setPrivacyOffsetY_B(56)
      .setCheckboxHidden(false)
      .setCheckBoxWidth(16)
      .setCheckBoxHeight(16)
      .setCheckedImgDrawable(CarrierAuthDrawables.makeCheckboxDrawable(context, true))
      .setUncheckedImgDrawable(CarrierAuthDrawables.makeCheckboxDrawable(context, false))
      // SDK 内置 privacyAlert 弹窗布局不可靠（自定义尺寸会拉伸到全屏，默认又太窄），
      // 且它只有一个按钮，无法实现设计的双按钮布局。这里关闭它，
      // 未勾选时点「一键登录」走 UIClickListener 弹自绘 AlertDialog。
      .setPrivacyAlertIsNeedShow(false)
      .setPrivacyAlertIsNeedAutoLogin(false)
      .setLogBtnToastHidden(true)
      // 协议 WebView 的安全区：导航栏 + 状态栏都用白色，避免顶部被状态栏遮挡
      .setWebViewStatusBarColor(Color.WHITE)
      .setWebNavColor(Color.WHITE)
      .setWebNavTextColor(gray1)
      .setWebNavTextSizeDp(18)
      .create()
  }

  // 注册自绘控件：一键登录按钮下方的「暂不登录，先去逛逛」和底部的「用其它方式登录」圆形入口
  fun registerCustomViews(context: Context, onUserExit: () -> Unit, onUserSwitch: () -> Unit) {
    // 重复进入授权页时先清理旧的自绘控件，避免 SDK 叠加注册
    helper.removeAuthRegisterViewConfig()

    val skipBtn = TextView(context).apply {
      text = "暂不登录，先去逛逛"
      textSize = 12f
      setTextColor(Color.rgb(153, 153, 153)) // #999999
      gravity = Gravity.CENTER
      setOnClickListener { onUserExit() }
    }
    val bodyTopDp = statusBarHeightDp(context) + authNavHeightDp
    skipBtn.layoutParams = RelativeLayout.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.WRAP_CONTENT,
    ).apply {
      topMargin = dp(context, (skipEntryScreenTopDp - bodyTopDp).toFloat())
    }

    // 底部「用其它方式登录」入口：40dp 圆形底图 + 12dp #808080 文字，点击切换到验证码登录
    val otherWay = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      val icon = ImageView(context).apply {
        setImageResource(R.drawable.carrier_auth_other_way)
      }
      val label = TextView(context).apply {
        text = "用其它方式登录"
        textSize = 12f
        setTextColor(Color.rgb(128, 128, 128)) // #808080
        gravity = Gravity.CENTER
      }
      addView(icon, LinearLayout.LayoutParams(dp(context, 40f), dp(context, 40f)))
      addView(
        label,
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
          topMargin = dp(context, 4f)
        },
      )
      setOnClickListener { onUserSwitch() }
    }
    // 图标底部距协议栏顶部 64dp；协议栏距屏底 56dp、两行 12dp 文字约 34dp 高
    otherWay.layoutParams = RelativeLayout.LayoutParams(
      ViewGroup.LayoutParams.WRAP_CONTENT,
      ViewGroup.LayoutParams.WRAP_CONTENT,
    ).apply {
      addRule(RelativeLayout.CENTER_HORIZONTAL)
      addRule(RelativeLayout.ALIGN_PARENT_BOTTOM)
      bottomMargin = dp(context, (56 + 34 + 64).toFloat())
    }

    helper.addAuthRegistViewConfig(
      "carrier_auth_skip_entry",
      AuthRegisterViewConfig.Builder()
        .setRootViewId(AuthRegisterViewConfig.RootViewId.ROOT_VIEW_ID_BODY)
        .setView(skipBtn)
        .build(),
    )
    helper.addAuthRegistViewConfig(
      "carrier_auth_other_way",
      AuthRegisterViewConfig.Builder()
        .setRootViewId(AuthRegisterViewConfig.RootViewId.ROOT_VIEW_ID_BODY)
        .setView(otherWay)
        .build(),
    )
  }

}
