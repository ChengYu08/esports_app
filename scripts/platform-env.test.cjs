const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadPlatformEnvironment } = require('./platform-env.cjs');

test('平台加载只保留共用配置与本端配置', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-env-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'config/env');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'production.common.env'), 'EXPO_PUBLIC_ENVIRONMENT=production\n');
  fs.writeFileSync(path.join(dir, 'production.android.env'), 'EXPO_PUBLIC_API_BASE_URL_ANDROID=https://android.invalid\nVIVO_PUSH_APP_ID=android-native\n');
  fs.writeFileSync(path.join(dir, 'production.ios.env'), 'EXPO_PUBLIC_API_BASE_URL_IOS=https://ios.invalid\n');
  const inherited = { EXPO_PUBLIC_API_BASE_URL_IOS: 'old-ios', EXPO_PUBLIC_API_BASE_URL_ANDROID: 'old-android', EXPO_PUBLIC_UNUSED: 'old', VIVO_PUSH_APP_ID: 'old-vivo' };
  const android = loadPlatformEnvironment('prod', 'android', inherited, root);
  const ios = loadPlatformEnvironment('prod', 'ios', inherited, root);
  assert.equal(android.EXPO_PUBLIC_API_BASE_URL_ANDROID, 'https://android.invalid');
  assert.equal(android.EXPO_PUBLIC_API_BASE_URL_IOS, undefined);
  assert.equal(android.VIVO_PUSH_APP_ID, 'android-native');
  assert.equal(ios.EXPO_PUBLIC_API_BASE_URL_IOS, 'https://ios.invalid');
  assert.equal(ios.EXPO_PUBLIC_API_BASE_URL_ANDROID, undefined);
  assert.equal(ios.VIVO_PUSH_APP_ID, undefined);
  assert.equal(ios.EXPO_PUBLIC_UNUSED, undefined);
  assert.equal(ios.EXPO_NO_DOTENV, '1');
  fs.appendFileSync(path.join(dir, 'production.ios.env'), 'EXPO_PUBLIC_MI_PUSH_APP_KEY=wrong\n');
  assert.throws(() => loadPlatformEnvironment('prod', 'ios', inherited, root), /不支持配置项/);
});
