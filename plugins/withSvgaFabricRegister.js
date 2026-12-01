const {
  createRunOncePlugin,
  withAppDelegate,
} = require('@expo/config-plugins');

const TAG = 'with-svga-fabric-register';

// MARKER comments let us remove old generated code on re-prebuild
const MARKER = '// SvgaFabricRegister:';

// RN 0.76+ 新架构下，rn-newarch-svga-player 等"编译期自动发现"未覆盖的第三方
// Fabric 组件需在 RN 启动前手动注册，否则运行时报
// "Unimplemented component: <RNSvgaPlayer>"
const REGISTRATION_CALL = `
    ${MARKER} 手动注册第三方 Fabric 组件（见文件末尾辅助函数）
    registerThirdPartyFabricComponent('RNSvgaPlayer')`;

const HELPER_FUNC = `
${MARKER} 通过 ObjC 运行时向 Fabric 组件工厂注册第三方组件视图类
${MARKER}（组件类与工厂均无 Swift 接口，Pod 为 ObjC 静态库）
private func registerThirdPartyFabricComponent(_ componentName: String) {
  guard let factoryClass = NSClassFromString("RCTComponentViewFactory"),
    let factory = (factoryClass as? NSObject.Type)?
      .perform(Selector(("currentComponentViewFactory")))?
      .takeUnretainedValue() as? NSObject,
    let componentClass = NSClassFromString(componentName)
  else {
    print("[AppDelegate] SVGA 组件注册失败：找不到 \\(componentName) 或组件工厂")
    return
  }
  factory.perform(Selector(("registerComponentViewClass:")), with: componentClass)
}
`;

function withSvgaFabricRegister(config) {
  return withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== 'swift') {
      throw new Error(`${TAG} requires Swift AppDelegate.`);
    }
    if (mod.modResults.contents.includes(MARKER)) return mod;

    // 1. 调用点：插在 reactNativeFactory = factory 之后（须早于 RN 启动）
    mod.modResults.contents = mod.modResults.contents.replace(
      /(reactNativeFactory = factory\n)/,
      `$1${REGISTRATION_CALL}\n`,
    );

    // 2. 辅助函数追加到文件末尾
    mod.modResults.contents += HELPER_FUNC;

    return mod;
  });
}

module.exports = createRunOncePlugin(withSvgaFabricRegister, TAG, '1.0.0');
