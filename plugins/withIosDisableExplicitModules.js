const { IOSConfig, withXcodeProject } = require("expo/config-plugins");

/**
 * Xcode 26 及更高版本会默认启用 Swift 显式模块扫描。
 * React Native 0.86 的预编译依赖与 CocoaPods 静态库需要关闭该选项，
 * 否则归档时 SwiftGeneratePch 会在 Pod 产物生成前读取不存在的 modulemap。
 */
function withIosDisableExplicitModules(config) {
  return withXcodeProject(config, (mod) => {
    const [, appTarget] = IOSConfig.Target.findFirstNativeTarget(mod.modResults);
    const buildConfigurations = IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
      mod.modResults,
      appTarget.buildConfigurationList,
    );

    buildConfigurations.forEach(([, buildConfiguration]) => {
      buildConfiguration.buildSettings.SWIFT_ENABLE_EXPLICIT_MODULES = "NO";
    });

    return mod;
  });
}

module.exports = withIosDisableExplicitModules;
