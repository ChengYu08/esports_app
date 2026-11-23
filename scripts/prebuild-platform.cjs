const { spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
const platformIndex = args.indexOf('--platform');
const platform = platformIndex >= 0 ? args[platformIndex + 1] : '';
if (!['android', 'ios'].includes(platform)) {
  throw new Error('prebuild 必须通过 --platform android 或 --platform ios 指定单个平台。');
}
const environment = process.env.APP_BUILD_ENV || 'test';
const result = spawnSync(process.execPath, [require.resolve('expo/bin/cli'), 'prebuild', ...args], {
  stdio: 'inherit',
  env: require('./platform-env.cjs').loadPlatformEnvironment(environment, platform),
});
if (result.error) { throw result.error; }
process.exitCode = result.status ?? 1;
