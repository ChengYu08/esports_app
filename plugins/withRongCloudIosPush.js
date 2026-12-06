const {
  createRunOncePlugin,
  withInfoPlist,
  withAppDelegate,
  withEntitlementsPlist,
} = require('@expo/config-plugins');

const TAG = 'with-rongcloud-ios-push';

// MARKER comments let us remove old generated code on re-prebuild
const MARKER = '// RongCloudPush:';

// 1. Import UserNotifications (must be at file scope, top of file)
const IMPORT_SNIPPET = `import UserNotifications
`;

// 2. 请求推送权限并注册远程通知。
const APP_DELEGATE_SNIPPET = `
    ${MARKER} request authorization and register for remote notifications
    let rongPushCenter = UNUserNotificationCenter.current()
    rongPushCenter.delegate = self
    rongPushCenter.requestAuthorization(options: [.alert, .badge, .sound]) { granted, _ in
      if granted {
        DispatchQueue.main.async {
          application.registerForRemoteNotifications()
        }
      }
    }
`;

// 3. Forward APNs deviceToken to RongCloud SDK before any JS connect() call
const DEVICE_TOKEN_HANDLER = `
  ${MARKER} forward APNs deviceToken to RongCloud SDK
  public override func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    RongCloudPushHandler.shared.didRegisterForRemoteNotifications(deviceToken: deviceToken)
  }

  ${MARKER} log APNs registration failure (missing aps-environment entitlement, bad profile, etc.)
  public override func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    print("[RongCloudPush] APNs registration failed: \\(error.localizedDescription)")
  }
`;

// 3b. Capture cold-start notification from launchOptions (before JS is ready)
const LAUNCH_OPTIONS_CAPTURE = `
    // RongCloudPush: capture cold-start push notification
    if let rongRemoteNotification = launchOptions?[UIApplication.LaunchOptionsKey.remoteNotification] as? [AnyHashable: Any],
       let rongRcData = rongRemoteNotification["rc"] as? [String: Any] {
      let rongTargetId = rongRcData["tId"] as? String ?? ""
      if !rongTargetId.isEmpty {
        UserDefaults.standard.set(["targetId": rongTargetId], forKey: "rongPushPendingClick")
      }
    }
`;

// 3b-2. Insert cold-start capture AFTER super.application() returns, avoiding race with JS init
const LAUNCH_OPTIONS_INJECTION = `
    let rongLaunchResult = super.application(application, didFinishLaunchingWithOptions: launchOptions)
${LAUNCH_OPTIONS_CAPTURE}
    return rongLaunchResult
`;

// 3c. Handle notification tap → save targetId for JS to read on next launch
const NOTIFICATION_TAP_HANDLER = `
  ${MARKER} handle notification tap
  @objc public func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    let userInfo = response.notification.request.content.userInfo
    print("[RongCloudPush] notification tap userInfo: \\(userInfo)")
    if let rcData = userInfo["rc"] as? [String: Any] {
      let targetId = rcData["tId"] as? String ?? ""
      let conversationType = rcData["cType"] as? String ?? ""
      if !targetId.isEmpty {
        UserDefaults.standard.set(
          ["targetId": targetId, "conversationType": conversationType],
          forKey: "rongPushPendingClick"
        )
      }
    }
    completionHandler()
  }
`;

// 4. Handler class (imports RongIMWrapper, calls setDeviceToken)
const HANDLER_CLASS = `
${MARKER} push handler
import RongIMWrapper

final class RongCloudPushHandler {
  static let shared = RongCloudPushHandler()
  private var didSetToken = false

  func didRegisterForRemoteNotifications(deviceToken: Data) {
    guard !didSetToken else { return }
    didSetToken = true
    RCIMIWEngine.setDeviceToken(deviceToken)
  }
}
`;

function withRongCloudIosPush(config) {
  // 1. Add remote-notification to UIBackgroundModes
  config = withInfoPlist(config, (mod) => {
    const modes = mod.modResults.UIBackgroundModes || [];
    if (!modes.includes('remote-notification')) {
      mod.modResults.UIBackgroundModes = [...modes, 'remote-notification'];
    }
    return mod;
  });

  // 2. Add aps-environment entitlement (required for APNs on iOS)
  config = withEntitlementsPlist(config, (mod) => {
    if (!mod.modResults['aps-environment']) {
      // Use 'development' for debug builds; EAS production builds will use 'production'
      mod.modResults['aps-environment'] =
        process.env.APP_APNS_ENVIRONMENT ?? (process.env.EAS_BUILD_PROFILE === 'production' ? 'production' : 'development');
    }
    return mod;
  });

  // 3. Inject push registration into AppDelegate.swift
  config = withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== 'swift') {
      throw new Error(`${TAG} requires Swift AppDelegate.`);
    }
    if (mod.modResults.contents.includes(MARKER)) return mod;

    // 3a. Add UserNotifications import at the very top (before all other imports)
    mod.modResults.contents = IMPORT_SNIPPET + mod.modResults.contents;

    // 3a-2. 确保 AppDelegate 实现通知代理协议。
    if (!mod.modResults.contents.includes('UNUserNotificationCenterDelegate')) {
      mod.modResults.contents = mod.modResults.contents.replace(
        /class AppDelegate: ExpoAppDelegate(, [^{]+)? \{/,
        (match, existingConformances = '') => {
          const conformances = existingConformances
            ? `${existingConformances}, UNUserNotificationCenterDelegate`
            : ', UNUserNotificationCenterDelegate';
          return `class AppDelegate: ExpoAppDelegate${conformances} {`;
        },
      );
    }

    // 3b. 在创建 React Native 工厂后请求通知权限，不依赖窗口启动方式。
    mod.modResults.contents = mod.modResults.contents.replace(
      /(    reactNativeFactory = factory\n)/,
      `$1\n${APP_DELEGATE_SNIPPET}`,
    );

    // 3c. Replace "return super.application(...)" with capture + return pattern
    mod.modResults.contents = mod.modResults.contents.replace(
      /return super\.application\(application, didFinishLaunchingWithOptions: launchOptions\)/,
      `${LAUNCH_OPTIONS_INJECTION.trim()}`,
    );

    // 3d. Insert deviceToken handler into AppDelegate class body
    //     (AppDelegate class ends right before "class ReactNativeDelegate")
    const classBoundary = mod.modResults.contents.indexOf('class ReactNativeDelegate');
    if (classBoundary !== -1) {
      const beforeBoundary = mod.modResults.contents.slice(0, classBoundary);
      const lastClose = beforeBoundary.lastIndexOf('}');
      if (lastClose !== -1) {
        mod.modResults.contents =
          beforeBoundary.slice(0, lastClose) +
          DEVICE_TOKEN_HANDLER +
          NOTIFICATION_TAP_HANDLER +
          beforeBoundary.slice(lastClose) +
          mod.modResults.contents.slice(classBoundary);
      }
    }

    // 3e. Append handler class at end of file
    mod.modResults.contents += HANDLER_CLASS;

    return mod;
  });

  return config;
}

module.exports = createRunOncePlugin(withRongCloudIosPush, TAG, '1.3.0');
