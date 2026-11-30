const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
const targetPlatform = process.env.APP_CONFIG_PLATFORM;
if (!['android', 'ios', 'web'].includes(targetPlatform)) {
  throw new Error('必须通过项目脚本指定 APP_CONFIG_PLATFORM 后启动 Metro。');
}
const selectedEnv = require('./scripts/platform-env.cjs').loadPlatformEnvironment(process.env.APP_BUILD_ENV ?? (process.env.EXPO_PUBLIC_ENVIRONMENT === 'production' ? 'prod' : 'test'), targetPlatform);
for (const key of Object.keys(process.env)) {
  if ((key.startsWith('EXPO_PUBLIC_') || key === 'VIVO_PUSH_APP_ID' || key === 'VIVO_PUSH_APP_KEY') && !Object.hasOwn(selectedEnv, key)) {
    delete process.env[key];
  }
}
// react-native-video 的 package exports 按 import/require 条件分别解析到 lib/module 与 lib/commonjs
// 两份产物（Metro 对 ESM import 语句取 import 条件、对 require() 取 require 条件）：盼友圈用 ESM
// import 引入 VideoView，语聊房/频道 RTC 用 require 引入 setAudioSessionManagementDisabled，
// 两种写法会把 RNCVideoView 的 codegen spec 各打一份进 bundle，第二次注册直接崩溃
// "Tried to register two views with the same name RNCVideoView"。
// 这里把裸包名统一钉到 lib/commonjs 入口，保证整个 bundle 只加载并注册一次视频组件。
const reactNativeVideoEntry = path.join(__dirname, 'node_modules', 'react-native-video', 'lib', 'commonjs', 'index.js');
if (targetPlatform) {
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (platform && platform !== targetPlatform) {
      throw new Error(`当前 Metro 服务使用 ${targetPlatform} 配置，不能为 ${platform} 构建；请启动对应平台的服务。`);
    }
    if (moduleName === 'react-native-video') {
      return { type: 'sourceFile', filePath: reactNativeVideoEntry };
    }
    return context.resolveRequest(context, moduleName, platform);
  };
}
module.exports = config;
