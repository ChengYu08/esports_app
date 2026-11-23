const { spawnSync } = require('node:child_process');
const { loadPlatformEnvironment } = require('./platform-env.cjs');
const platform = process.env.EAS_BUILD_PLATFORM;
const profile = process.env.EAS_BUILD_PROFILE;
if (!['android', 'ios'].includes(platform) || !['production', 'preview', 'development'].includes(profile)) {
  throw new Error('EAS 构建必须明确指定受支持的构建配置与平台。');
}
const values = loadPlatformEnvironment(profile === 'production' ? 'prod' : 'test', platform, {});
const keys = new Set([...Object.keys(process.env).filter((key) => (key.startsWith('EXPO_PUBLIC_') || key === 'VIVO_PUSH_APP_ID' || key === 'VIVO_PUSH_APP_KEY')), ...Object.keys(values).filter((key) => (key.startsWith('EXPO_PUBLIC_') || key === 'VIVO_PUSH_APP_ID' || key === 'VIVO_PUSH_APP_KEY'))]);
for (const key of keys) {
  const result = spawnSync('set-env', [key, values[key] ?? ''], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (result.error || result.status !== 0) {
    throw new Error(`无法设置 EAS 环境变量：${key}`);
  }
}
for (const [key, value] of Object.entries({ EXPO_NO_DOTENV: '1', APP_CONFIG_PLATFORM: platform, APP_BUILD_ENV: profile === 'production' ? 'prod' : 'test', APP_APNS_ENVIRONMENT: profile === 'production' ? 'production' : 'development' })) {
  const result = spawnSync('set-env', [key, value], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (result.error || result.status !== 0) {
    throw new Error(`无法设置 EAS 环境变量：${key}`);
  }
}
