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
if (targetPlatform) {
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (platform && platform !== targetPlatform) {
      throw new Error(`当前 Metro 服务使用 ${targetPlatform} 配置，不能为 ${platform} 构建；请启动对应平台的服务。`);
    }
    return context.resolveRequest(context, moduleName, platform);
  };
}
module.exports = config;
