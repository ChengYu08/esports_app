const {
  createRunOncePlugin,
  withAppDelegate,
  withInfoPlist,
} = require('@expo/config-plugins');

const TAG = 'with-ios-scene-lifecycle';

function withIosSceneManifest(config) {
  return withInfoPlist(config, (mod) => {
    mod.modResults.UIApplicationSceneManifest = {
      ...(mod.modResults.UIApplicationSceneManifest ?? {}),
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        ...(mod.modResults.UIApplicationSceneManifest?.UISceneConfigurations ?? {}),
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: 'EXExpoAppSceneDelegate',
          },
        ],
      },
    };

    return mod;
  });
}

function withIosSceneAppDelegate(config) {
  return withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== 'swift') {
      throw new Error(`${TAG} requires Swift AppDelegate.`);
    }

    let contents = mod.modResults.contents;

    if (!contents.includes('ExpoReactNativeFactoryProvider')) {
      contents = contents.replace(
        /class AppDelegate: ExpoAppDelegate(, [^{]+)? \{/,
        (match, existingConformances = '') => {
          const conformances = existingConformances
            ? `${existingConformances}, ExpoReactNativeFactoryProvider`
            : ', ExpoReactNativeFactoryProvider';
          return `class AppDelegate: ExpoAppDelegate${conformances} {`;
        },
      );
    }

    // Scene 生命周期下由 ExpoAppSceneDelegate 创建窗口并启动 React Native。
    contents = contents.replace(
      /\n#if os\(iOS\) \|\| os\(tvOS\)\n    window = UIWindow\(frame: UIScreen\.main\.bounds\)\n    factory\.startReactNative\(\n      withModuleName: "main",\n      in: window,\n      launchOptions: launchOptions\)\n\n?/,
      '\n',
    );

    contents = contents.replace(
      /\n#endif\n(?=\s*(?:return super\.application|let rongLaunchResult))/,
      '\n',
    );

    mod.modResults.contents = contents;
    return mod;
  });
}

function withIosSceneLifecycle(config) {
  config = withIosSceneManifest(config);
  config = withIosSceneAppDelegate(config);
  return config;
}

module.exports = createRunOncePlugin(withIosSceneLifecycle, TAG, '1.0.0');
