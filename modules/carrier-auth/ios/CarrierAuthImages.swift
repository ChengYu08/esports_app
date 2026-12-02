import CoreText
import UIKit

enum CarrierAuthImages {
  /// MiSans Bold（Figma 号码栏字体，Fontmin 子集只含号码所需字符），注册一次进程内复用
  static let numberFont: UIFont? = {
    guard let url = Bundle.main.url(forResource: "carrier_auth_number", withExtension: "ttf") else {
      NSLog("\(CarrierAuthConfiguration.logTag) MiSans font resource not found in main bundle")
      return nil
    }
    // process 域重复注册会返回 false，忽略后直接取字体即可
    CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    return UIFont(name: "MiSans-Bold", size: 32)
  }()

  /// 勾选框图片：16pt 圆形，未勾选灰描边，勾选品牌红底 + 白色对勾（与 Figma Checkbox/Small-16 一致）。
  static func makeCheckboxImage(checked: Bool) -> UIImage {
    let uncheckedBorder = UIColor(red: 204.0 / 255, green: 204.0 / 255, blue: 204.0 / 255, alpha: 1) // #CCCCCC
    let size = CGSize(width: 16, height: 16)
    let renderer = UIGraphicsImageRenderer(size: size)
    return renderer.image { _ in
      let rect = CGRect(x: 1, y: 1, width: 14, height: 14)
      let circle = UIBezierPath(ovalIn: rect)
      if checked {
        CarrierAuthAppearance.brandPrimary.setFill()
        circle.fill()
        let check = UIBezierPath()
        // 对勾（16 视口坐标）
        check.move(to: CGPoint(x: 4.5, y: 8.5))
        check.addLine(to: CGPoint(x: 7, y: 11))
        check.addLine(to: CGPoint(x: 11.8, y: 5.2))
        check.lineWidth = 1.6
        check.lineCapStyle = .round
        check.lineJoinStyle = .round
        UIColor.white.setStroke()
        check.stroke()
      } else {
        circle.lineWidth = 1
        uncheckedBorder.setStroke()
        circle.stroke()
      }
    }
  }

  /// 将无 @3x 后缀的位图按设计稿 pt 尺寸重绘，避免 UIKit 把 120px 当成 120pt。
  static func resizeImage(_ image: UIImage?, to size: CGSize) -> UIImage? {
    guard let image else {
      return nil
    }
    let renderer = UIGraphicsImageRenderer(size: size)
    return renderer.image { _ in
      image.draw(in: CGRect(origin: .zero, size: size))
    }
  }

  /// 将顶部装饰图和白色圆角内容区合成整页背景，避免 SDK 导航栏下方的自绘容器裁剪图片。
  static func makeAuthPageBackground(screenSize: CGSize) -> UIImage? {
    guard screenSize.width > 0,
          screenSize.height > 0,
          let topImage = UIImage(named: "carrier_auth_top_bg") else {
      return nil
    }

    let topHeight = screenSize.width * 208.0 / 375.0
    let cardTop = screenSize.width * 196.0 / 375.0
    let renderer = UIGraphicsImageRenderer(size: screenSize)
    return renderer.image { _ in
      UIColor.white.setFill()
      UIRectFill(CGRect(origin: .zero, size: screenSize))
      topImage.draw(in: CGRect(x: 0, y: 0, width: screenSize.width, height: topHeight))

      let cardRect = CGRect(
        x: 0,
        y: cardTop,
        width: screenSize.width,
        height: screenSize.height - cardTop
      )
      let cardPath = UIBezierPath(
        roundedRect: cardRect,
        byRoundingCorners: [.topLeft, .topRight],
        cornerRadii: CGSize(width: 12, height: 12)
      )
      UIColor.white.setFill()
      cardPath.fill()
    }
  }

  /// SDK 的主体坐标从导航栏底部开始，设计稿坐标从屏幕顶部开始。
  static func currentStatusBarHeight() -> CGFloat {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    for scene in scenes where scene.activationState == .foregroundActive {
      if let height = scene.statusBarManager?.statusBarFrame.height, height > 0 {
        return height
      }
    }
    return 44
  }

  /// 24×24 左箭头（ChevronLeft），与二级页面 `@fluentui/react-native-icons` 的 ChevronLeft24Regular 视觉一致。
  static func makeBackArrowImage(color: UIColor) -> UIImage {
    let size = CGSize(width: 24, height: 24)
    let renderer = UIGraphicsImageRenderer(size: size)
    return renderer.image { _ in
      let path = UIBezierPath()
      // 中心在 (12, 12)，箭头朝左：M15.5 4.5 L8 12 L15.5 19.5
      path.move(to: CGPoint(x: 15.5, y: 4.5))
      path.addLine(to: CGPoint(x: 8, y: 12))
      path.addLine(to: CGPoint(x: 15.5, y: 19.5))
      path.lineWidth = 1.75
      path.lineCapStyle = .round
      path.lineJoinStyle = .round
      color.setStroke()
      path.stroke()
    }
  }
}
