const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
function resolveTargetPlatform() {
  const configuredPlatform = process.env.APP_CONFIG_PLATFORM?.trim();
  if (configuredPlatform) {
    return configuredPlatform;
  }
  if (process.env.PLATFORM_NAME?.startsWith('iphone')) {
    return 'ios';
  }
  return undefined;
}

const targetPlatform = resolveTargetPlatform();
if (!['android', 'ios', 'web'].includes(targetPlatform)) {
  throw new Error('必须通过项目脚本或 Xcode 构建环境指定 APP_CONFIG_PLATFORM 后启动 Metro。');
}
const buildEnvironment = process.env.APP_BUILD_ENV ?? (process.env.CONFIGURATION?.startsWith('Release') || process.env.EXPO_PUBLIC_ENVIRONMENT === 'production' ? 'prod' : 'test');
const selectedEnv = require('./scripts/platform-env.cjs').loadPlatformEnvironment(buildEnvironment, targetPlatform);
for (const key of Object.keys(process.env)) {
  if ((key.startsWith('EXPO_PUBLIC_') || key === 'VIVO_PUSH_APP_ID' || key === 'VIVO_PUSH_APP_KEY') && !Object.hasOwn(selectedEnv, key)) {
    delete process.env[key];
  }
}
for (const key of Object.keys(selectedEnv)) {
  if (key.startsWith('EXPO_PUBLIC_') || key === 'VIVO_PUSH_APP_ID' || key === 'VIVO_PUSH_APP_KEY') {
    process.env[key] = selectedEnv[key];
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
