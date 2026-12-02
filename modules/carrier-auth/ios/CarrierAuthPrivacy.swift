import ATAuthSDK
import UIKit

enum CarrierAuthPrivacy {
  static func configure(_ model: TXCustomModel) {
    // 协议：checkbox 16pt 默认未勾选，文案带「未注册用户在登录成功后自动创建账号」后缀
    model.privacyPreText = "已阅读并同意"
    model.privacySufText = "，未注册用户在登录成功后自动创建账号(未满18周岁用户禁止注册使用)"
    // 运营商协议走 SDK 内置占位符（点击跳到对应运营商官方页面），
    // 不要占用 privacyOne/Two/Three —— 那些槽位塞运营商协议会被 SDK 用自家 URL 覆盖，导致点击不生效
    model.privacyOperatorPreText = "《运营商协议》"
    model.privacyOperatorSufText = ""
    model.privacyOperatorColor = CarrierAuthAppearance.linkBlue
    model.privacyOne = ["《用户协议》", CarrierAuthConfiguration.userAgreementURL]
    model.privacyTwo = ["《隐私政策》", CarrierAuthConfiguration.privacyPolicyURL]
    model.privacyColors = [CarrierAuthAppearance.gray9, CarrierAuthAppearance.linkBlue]
    model.privacyFont = .systemFont(ofSize: 12)
    model.checkBoxIsChecked = false
    model.checkBoxIsHidden = false
    // checkBoxWH 默认 0，SDK 头文件要求"必须大于0"，不设置会渲染成零尺寸导致勾选框不可见
    model.checkBoxWH = 16
    model.checkBoxImages = [CarrierAuthImages.makeCheckboxImage(checked: false), CarrierAuthImages.makeCheckboxImage(checked: true)]
    // 新增未成年人提示后协议会多一行，主动预留三行高度，避免 SDK 按旧文案高度贴底后裁掉内容。
    // 协议区距底部增加到 102pt，避免文案贴近底部；左右仍为 32pt。
    model.privacyFrameBlock = { _, superViewSize, _ in
      let privacyHeight: CGFloat = 54
      let privacyBottomSpacing: CGFloat = 102
      return CGRect(
        x: 32,
        y: superViewSize.height - privacyBottomSpacing - privacyHeight,
        width: superViewSize.width - 64,
        height: privacyHeight
      )
    }

    // 二次协议弹窗（Figma：白底 12pt 圆角，标题 16 #333，正文 14 #666，
    // 双按钮「不同意」白描边 /「同意协议并继续」红底，高 36 圆角 8，蒙层 60%）
    model.privacyAlertIsNeedShow = true
    model.privacyAlertIsNeedAutoLogin = true
    model.privacyAlertTitleContent = "阅读并同意以下协议"
    model.privacyAlertTitleFont = .systemFont(ofSize: 16, weight: .semibold)
    model.privacyAlertTitleColor = CarrierAuthAppearance.gray11
    model.privacyAlertContentFont = .systemFont(ofSize: 14)
    model.privacyAlertLineSpaceDp = 5
    model.privacyAlertContentColors = [CarrierAuthAppearance.gray10, CarrierAuthAppearance.linkBlue]
    model.privacyAlertOperatorColor = CarrierAuthAppearance.linkBlue
    model.privacyAlertOneColor = CarrierAuthAppearance.linkBlue
    model.privacyAlertTwoColor = CarrierAuthAppearance.linkBlue
    model.privacyAlertContentAlignment = .left
    model.privacyAlertPreText = "已阅读并同意"
    model.privacyAlertSufText = "，未注册用户在登录成功后自动创建账号(未满18周岁用户禁止注册使用)"
    // SDK 自带单个确认按钮，把它定位到右半边充当「同意协议并继续」，
    // 左半边的「不同意」用 customViewBlock 自绘，点击只关弹窗不继续登录
    model.privacyAlertBtnContent = "同意协议并继续"
    model.privacyAlertButtonFont = .systemFont(ofSize: 14, weight: .semibold)
    // buttonTextColors 需要 [normal, highlighted]，单个会被 SDK 越界读取
    model.privacyAlertButtonTextColors = [UIColor.white, UIColor.white]
    let alertBtnImage = UIGraphicsImageRenderer(size: CGSize(width: 16, height: 36)).image { _ in
      let path = UIBezierPath(roundedRect: CGRect(x: 0, y: 0, width: 16, height: 36), cornerRadius: 8)
      CarrierAuthAppearance.brandPrimary.setFill()
      path.fill()
    }.resizableImage(withCapInsets: UIEdgeInsets(top: 8, left: 8, bottom: 8, right: 8), resizingMode: .stretch)
    model.privacyAlertBtnBackgroundImages = [alertBtnImage, alertBtnImage, alertBtnImage]
    model.privacyAlertBtnCornerRadius = 8
    // 新增未成年人提示后正文会多一行，弹窗与正文区同步增高，给按钮保留独立空间。
    model.privacyAlertFrameBlock = { _, superViewSize, _ in
      let width = min(295, superViewSize.width - 32)
      let height: CGFloat = 196
      return CGRect(
        x: (superViewSize.width - width) / 2,
        y: (superViewSize.height - height) / 2,
        width: width,
        height: height
      )
    }
    model.privacyAlertTitleFrameBlock = { _, superViewSize, _ in
      CGRect(x: 16, y: 16, width: superViewSize.width - 32, height: 24)
    }
    model.privacyAlertPrivacyContentFrameBlock = { _, superViewSize, _ in
      CGRect(x: 16, y: 52, width: superViewSize.width - 32, height: 88)
    }
    // 按钮行：左按钮 86、间距 12、右按钮占满剩余宽度，距底部 16。
    model.privacyAlertButtonFrameBlock = { _, superViewSize, _ in
      CGRect(x: 114, y: superViewSize.height - 52, width: superViewSize.width - 130, height: 36)
    }
    // 弹窗四角圆角 [左上, 左下, 右下, 右上]
    model.privacyAlertCornerRadiusArray = [NSNumber(value: 12), NSNumber(value: 12), NSNumber(value: 12), NSNumber(value: 12)]
    model.privacyAlertCloseButtonIsNeedShow = false
    model.tapPrivacyAlertMaskCloseAlert = false
    model.privacyAlertMaskAlpha = 0.6
    final class AlertViewBox {
      weak var disagree: UIControl?
    }
    let alertBox = AlertViewBox()
    model.privacyAlertCustomViewBlock = { superAlertView in
      let disagree = UIButton(type: .system)
      disagree.setTitle("不同意", for: .normal)
      disagree.setTitleColor(CarrierAuthAppearance.gray11, for: .normal)
      disagree.titleLabel?.font = .systemFont(ofSize: 14, weight: .semibold)
      disagree.layer.borderColor = CarrierAuthAppearance.grayBorder.cgColor
      disagree.layer.borderWidth = 1
      disagree.layer.cornerRadius = 8
      disagree.addAction(
        UIAction(handler: { _ in TXCommonHandler.sharedInstance().closePrivactAlertView() }),
        for: .touchUpInside
      )
      superAlertView.addSubview(disagree)
      alertBox.disagree = disagree
    }
    model.privacyAlertCustomViewLayoutBlock = { _, _, _, buttonFrame, _ in
      alertBox.disagree?.frame = CGRect(x: 16, y: buttonFrame.minY, width: 86, height: buttonFrame.height)
    }

    // 协议 WebView 的安全区：白底 + 深色返回箭头 + 黑色标题，与一键登录页保持一致
    model.privacyNavColor = .white
    model.privacyNavTitleColor = CarrierAuthAppearance.gray1
    model.privacyNavTitleFont = .systemFont(ofSize: 18, weight: .semibold)
    model.privacyNavBackImage = CarrierAuthImages.makeBackArrowImage(color: CarrierAuthAppearance.gray1)
  }
}
