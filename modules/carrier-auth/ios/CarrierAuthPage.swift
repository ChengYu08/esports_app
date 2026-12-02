import ATAuthSDK
import UIKit

enum CarrierAuthPage {
  /// Figma 授权页设计稿（375x812 基准）的内容纵坐标，均相对屏幕顶部：
  /// 顶部背景图 208pt 高（卡片上叠 12pt），卡片内 padding-top 64，
  /// slogan → 间距 12 → 号码 → 间距 56 → 登录按钮（高 42）。
  private static let sloganScreenTopY: CGFloat = 260
  private static let numberScreenTopY: CGFloat = 294
  private static let loginScreenTopY: CGFloat = 388
  private static let authNavHeight: CGFloat = 44

  /// 自绘控件的 tag，customViewLayoutBlock 里按 tag 取回设置 frame
  private static let skipBtnTag = 902
  private static let otherWayTag = 903

  static func makeModel(
    screenSize: CGSize,
    onUserExit: @escaping () -> Void,
    onUserSwitch: @escaping () -> Void
  ) -> TXCustomModel {
    // Figma 设计稿颜色常量
    let authBodyTop = CarrierAuthImages.currentStatusBarHeight() + Self.authNavHeight

    let model = TXCustomModel()
    // 授权页进出不做动画：退出时 RN 侧会立即盖一层全屏加载遮罩，
    // SDK 默认的 present/dismiss 动画会和遮罩淡入打架，看起来像闪回登录页。
    model.animationDuration = 0
    model.navIsHidden = false
    model.prefersStatusBarHidden = false
    // 顶部图作为整页背景绘制，导航栏只承载返回按钮并透明悬浮，不占图片布局高度。
    model.navColor = .clear
    model.navBackImage = CarrierAuthImages.makeBackArrowImage(color: CarrierAuthAppearance.gray1)
    // Figma 导航栏无标题（返回箭头 + 空白）
    model.navTitle = NSAttributedString(string: "")
    model.backgroundColor = .white
    if let backgroundImage = CarrierAuthImages.makeAuthPageBackground(screenSize: screenSize) {
      model.backgroundImage = backgroundImage
    }
    model.backgroundImageContentMode = .scaleToFill
    model.logoIsHidden = true

    // slogan：「中国xx提供认证服务」，按当前 SIM 运营商生成文案
    let carrier = TXCommonUtils.getCurrentCarrierName() ?? ""
    let centered = NSMutableParagraphStyle()
    centered.alignment = .center
    model.sloganText = NSAttributedString(
      string: carrier.isEmpty ? "运营商提供认证服务" : "\(carrier)提供认证服务",
      attributes: [
        .foregroundColor: CarrierAuthAppearance.gray9,
        .font: UIFont.systemFont(ofSize: 14),
        .paragraphStyle: centered,
      ]
    )
    model.sloganFrameBlock = { _, _, frame in
      CGRect(
        x: frame.minX,
        y: Self.sloganScreenTopY - authBodyTop,
        width: frame.width,
        height: frame.height
      )
    }

    // 号码：MiSans Bold 32pt，加载失败退回系统字体
    model.numberColor = CarrierAuthAppearance.gray1
    model.numberFont = CarrierAuthImages.numberFont ?? .systemFont(ofSize: 32, weight: .semibold)
    model.numberFrameBlock = { _, _, frame in
      CGRect(
        x: frame.minX,
        y: Self.numberScreenTopY - authBodyTop,
        width: frame.width,
        height: frame.height
      )
    }

    // 登录按钮：高 42、圆角 8、左右边距 32
    model.loginBtnText = NSAttributedString(
      string: "一键登录",
      attributes: [
        .foregroundColor: UIColor.white,
        .font: UIFont.systemFont(ofSize: 14, weight: .semibold),
      ]
    )
    let buttonImage = UIGraphicsImageRenderer(size: CGSize(width: 16, height: 42)).image { _ in
      let path = UIBezierPath(roundedRect: CGRect(x: 0, y: 0, width: 16, height: 42), cornerRadius: 8)
      CarrierAuthAppearance.brandPrimary.setFill()
      path.fill()
    }.resizableImage(withCapInsets: UIEdgeInsets(top: 0, left: 8, bottom: 0, right: 8), resizingMode: .stretch)
    model.loginBtnBgImgs = [buttonImage, buttonImage, buttonImage]
    model.loginBtnFrameBlock = { screenSize, _, _ in
      CGRect(
        x: 32,
        y: Self.loginScreenTopY - authBodyTop,
        width: screenSize.width - 64,
        height: 42
      )
    }

    // 自绘控件：「暂不登录，先去逛逛」、底部「用其它方式登录」切换入口。
    // frame 在 customViewLayoutBlock 里参照 SDK 给出的 loginFrame/privacyFrame 定位。
    final class CustomViewBox {
      weak var skipBtn: UIControl?
      weak var otherWay: UIControl?
    }
    let box = CustomViewBox()
    model.customViewBlock = { superView in
      let skipBtn = UIButton(type: .system)
      skipBtn.tag = Self.skipBtnTag
      skipBtn.setTitle("暂不登录，先去逛逛", for: .normal)
      skipBtn.setTitleColor(CarrierAuthAppearance.gray3, for: .normal)
      skipBtn.titleLabel?.font = .systemFont(ofSize: 12)
      skipBtn.addAction(UIAction(handler: { _ in onUserExit() }), for: .touchUpInside)
      superView.addSubview(skipBtn)
      box.skipBtn = skipBtn

      var config = UIButton.Configuration.plain()
      config.image = CarrierAuthImages.resizeImage(
        UIImage(named: "carrier_auth_other_way"),
        to: CGSize(width: 40, height: 40)
      )
      config.imagePlacement = .top
      config.imagePadding = 8
      config.baseForegroundColor = CarrierAuthAppearance.gray9
      var title = AttributedString("用其它方式登录")
      title.font = .systemFont(ofSize: 12)
      config.attributedTitle = title
      config.contentInsets = .zero
      let otherWay = UIButton(configuration: config)
      otherWay.tag = Self.otherWayTag
      otherWay.addAction(UIAction(handler: { _ in onUserSwitch() }), for: .touchUpInside)
      superView.addSubview(otherWay)
      box.otherWay = otherWay
    }
    model.customViewLayoutBlock = { screenSize, _, _, _, _, _, _, loginFrame, _, privacyFrame in
      box.skipBtn?.frame = CGRect(x: 0, y: loginFrame.maxY + 16, width: screenSize.width, height: 20)
      // 「用其它方式登录」入口：图标 40 + 间距 8 + 文字 18，整组在协议区上方 40pt；
      // 文案 7 个字约 84pt，宽度要留够，否则会被截断
      let otherWaySize = CGSize(width: 100, height: 66)
      box.otherWay?.frame = CGRect(
        x: (screenSize.width - otherWaySize.width) / 2,
        y: privacyFrame.minY - 40 - otherWaySize.height,
        width: otherWaySize.width,
        height: otherWaySize.height
      )
    }

    CarrierAuthPrivacy.configure(model)
    // SDK 仅一个切换入口，已改用自绘「验证码」入口，隐藏内置 changeBtn
    model.changeBtnIsHidden = true
    return model
  }

}
