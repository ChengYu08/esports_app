package expo.modules.membervap

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MemberVapModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MemberVap")

    View(MemberVapView::class) {
      Events("onLoad", "onFinish", "onError")

      Prop("source") { view: MemberVapView, source: String? ->
        view.source = source
      }
      Prop("mode") { view: MemberVapView, mode: String? ->
        view.mode = mode ?: "fit"
      }
      Prop("loops") { view: MemberVapView, loops: Int? ->
        view.loops = (loops ?: 0).coerceAtLeast(0)
      }

      OnViewDidUpdateProps { view: MemberVapView -> view.updatePlayback() }
      OnViewDestroys { view: MemberVapView -> view.dispose() }
    }
  }
}
