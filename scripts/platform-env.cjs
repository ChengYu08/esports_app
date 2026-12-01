/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');

const allowedKeys = {
  common: new Set(['EXPO_PUBLIC_ENVIRONMENT', 'EXPO_PUBLIC_RONGCLOUD_APP_KEY', 'EXPO_PUBLIC_AGORA_APP_ID']),
  android: new Set(['EXPO_PUBLIC_API_BASE_URL_ANDROID', 'EXPO_PUBLIC_CLUB_ADMIN_URL_ANDROID', 'EXPO_PUBLIC_SSO_BASE_URL_ANDROID', 'EXPO_PUBLIC_PROTOCOL_BASE_URL_ANDROID', 'EXPO_PUBLIC_SSO_ANDROID_CLIENT_SECRET', 'EXPO_PUBLIC_ALIYUN_ANDROID_AUTH_KEY', 'EXPO_PUBLIC_MI_PUSH_APP_ID', 'EXPO_PUBLIC_MI_PUSH_APP_KEY', 'EXPO_PUBLIC_OPPO_PUSH_APP_KEY', 'EXPO_PUBLIC_OPPO_PUSH_APP_SECRET', 'EXPO_PUBLIC_ALIPAY_APP_ID', 'VIVO_PUSH_APP_ID', 'VIVO_PUSH_APP_KEY']),
  ios: new Set(['EXPO_PUBLIC_API_BASE_URL_IOS', 'EXPO_PUBLIC_SSO_BASE_URL_IOS', 'EXPO_PUBLIC_PROTOCOL_BASE_URL_IOS', 'EXPO_PUBLIC_SSO_IOS_CLIENT_SECRET', 'EXPO_PUBLIC_ALIYUN_IOS_AUTH_KEY']),
  web: new Set(),
};
// 埋点配置只允许存在于 Android 环境文件。
allowedKeys.android.add('EXPO_PUBLIC_TRACK_BASE_URL_ANDROID');
allowedKeys.android.add('EXPO_PUBLIC_TRACK_DEBUG_ANDROID');

function loadPlatformEnvironment(environment, platform, inherited = process.env, root = path.resolve(__dirname, '..')) {
  if (!['test', 'prod'].includes(environment) || !['android', 'ios', 'web'].includes(platform)) {
    throw new Error('必须指定 test/prod 和 android/ios/web。');
  }
  const mode = environment === 'prod' ? 'production' : 'development';
  const result = { ...inherited, EXPO_NO_DOTENV: '1', NODE_ENV: mode, APP_CONFIG_PLATFORM: platform, APP_BUILD_ENV: environment };
  for (const key of Object.keys(result)) {
    if (key.startsWith('EXPO_PUBLIC_') || key === 'VIVO_PUSH_APP_ID' || key === 'VIVO_PUSH_APP_KEY') {
      delete result[key];
    }
  }
  for (const group of ['common', platform]) {
    const file = path.join(root, 'config', 'env', `${mode}.${group}.env`);
    if (!fs.existsSync(file) && group === 'web') {
      continue;
    }
    const values = parseEnv(fs.readFileSync(file, 'utf8'));
    for (const [key, value] of Object.entries(values)) {
      if (!allowedKeys[group].has(key)) {
        throw new Error(`平台 ${group} 不支持配置项：${key}`);
      }
      if (Object.hasOwn(result, key)) {
        throw new Error(`环境变量重复：${key}`);
      }
      result[key] = value;
    }
  }
  return result;
}
module.exports = { loadPlatformEnvironment };
