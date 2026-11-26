const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadPlatformEnvironment } = require('./platform-env.cjs');
const root = path.resolve(__dirname, '..');
const marker = (platform, key) => `envmarker_${platform}_${key.toLowerCase()}`;
const values = Object.fromEntries(['android', 'ios'].map((platform) => [platform, loadPlatformEnvironment('prod', platform, {}, root)]));
for (const platform of ['android', 'ios']) {
  const opposite = platform === 'android' ? 'ios' : 'android';
  const env = { ...process.env, ...values[platform], NODE_ENV: 'production' };
  for (const key of Object.keys(env)) {
    if (key.startsWith('EXPO_PUBLIC_')) { delete env[key]; }
  }
  for (const [key, value] of Object.entries(values[platform])) {
    if (!key.startsWith('EXPO_PUBLIC_') || key === 'EXPO_PUBLIC_ENVIRONMENT') { continue; }
    env[key] = value.startsWith('http') ? `https://${marker(platform, key)}.invalid` : marker(platform, key);
  }
  for (const [key, value] of Object.entries(values[opposite])) {
    if (!key.startsWith('EXPO_PUBLIC_') || Object.hasOwn(values[platform], key)) { continue; }
    env[key] = value.startsWith('http') ? `https://${marker(opposite, key)}.invalid` : marker(opposite, key);
  }
  env.EXPO_PUBLIC_ENVIRONMENT = 'production';
  fs.mkdirSync(path.join(root, '.pushy'), { recursive: true });
  const out = fs.mkdtempSync(path.join(root, '.pushy', `sentinel-${platform}-`));
  const run = spawnSync(process.execPath, [require.resolve('expo/bin/cli'), 'export', '--platform', platform, '--no-bytecode', '--no-minify', '--clear', '--max-workers', '2', '--output-dir', out], { cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'] });
  if (run.error || run.status !== 0) { throw new Error(`${platform} bundle 导出失败`); }
  const dir = path.join(out, '_expo', 'static', 'js', platform);
  const bundle = fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((x) => x.endsWith('.js'))), 'utf8');
  const expected = marker(platform, platform === 'ios' ? 'EXPO_PUBLIC_API_BASE_URL_IOS' : 'EXPO_PUBLIC_API_BASE_URL_ANDROID');
  if (!bundle.includes(expected) || bundle.includes(`envmarker_${opposite}_`)) { throw new Error(`${platform} bundle 变量隔离检查失败`); }
  console.log(`${platform} bundle 平台标记检查通过`);
}
