package expo.modules.carrier.auth

import android.app.Activity
import android.app.Application
import android.os.Bundle
import java.lang.ref.WeakReference

// SDK 点击回调只提供 Application，需要跟踪授权页 Activity 作为协议弹窗宿主。
internal class CarrierAuthActivityTracker : Application.ActivityLifecycleCallbacks {
  private var application: Application? = null
  private var topActivity: WeakReference<Activity>? = null

  fun start(activity: Activity) {
    topActivity = WeakReference(activity)
    if (application == null) {
      application = activity.application
      application?.registerActivityLifecycleCallbacks(this)
    }
  }

  fun current(fallback: Activity?): Activity? {
    val activity = topActivity?.get()
    return if (activity != null && !activity.isFinishing && !activity.isDestroyed) {
      activity
    } else {
      fallback
    }
  }

  fun stop() {
    application?.unregisterActivityLifecycleCallbacks(this)
    application = null
    topActivity = null
  }

  override fun onActivityResumed(activity: Activity) {
    topActivity = WeakReference(activity)
  }

  override fun onActivityDestroyed(activity: Activity) {
    if (topActivity?.get() === activity) {
      topActivity = null
    }
  }

  override fun onActivityPaused(activity: Activity) {}
  override fun onActivityStopped(activity: Activity) {}
  override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
  override fun onActivityStarted(activity: Activity) {}
}
