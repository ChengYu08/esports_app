import ExpoModulesCore
import UIKit

public final class MemberVapModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MemberVap")

    View(MemberVapView.self) {
      Events("onLoad", "onFinish", "onError")

      Prop("source") { (view: MemberVapView, source: String?) in
        view.source = source
      }

      Prop("mode") { (view: MemberVapView, mode: String?) in
        view.mode = mode ?? "fit"
      }

      Prop("loops") { (view: MemberVapView, loops: Int?) in
        view.loops = loops ?? 0
      }

      OnViewDidUpdateProps { (view: MemberVapView) in
        view.updatePlayback()
      }
    }
  }
}

final class MemberVapView: ExpoView {
  let onLoad = EventDispatcher()
  let onFinish = EventDispatcher()
  let onError = EventDispatcher()

  var source: String?
  var mode = "fit"
  var loops = 0
  private let host = MemberVapHostView(frame: .zero)

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    isUserInteractionEnabled = false
    host.didLoad = { [weak self] in self?.onLoad([:]) }
    host.didFinish = { [weak self] in self?.onFinish([:]) }
    host.didFail = { [weak self] message in self?.onError(["message": message]) }
    addSubview(host)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    host.frame = bounds
  }

  func updatePlayback() {
    host.update(source: source, mode: mode, loops: max(0, loops))
  }
}
