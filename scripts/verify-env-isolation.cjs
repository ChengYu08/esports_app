/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { loadPlatformEnvironment } = require('./platform-env.cjs');
const root = path.resolve(__dirname, '..');
const marker = (platform, key) => `envmarker_${platform}_${key.toLowerCase()}`;
const trackingKey = 'EXPO_PUBLIC_TRACK_BASE_URL_ANDROID';
const environments = ['test', 'prod'];
const platforms = ['android', 'ios'];
const forbiddenHosts = environments.map((environment) => new URL(loadPlatformEnvironment(environment, 'android', {}, root)[trackingKey]).hostname);

function* files(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      yield* files(file);
    } else {
      yield file;
    }
  }
}

// 源码检查覆盖 iOS 平台文件、原生模块和 iOS 环境配置。
for (const directory of ['src', 'modules', 'config/env']) {
  for (const file of files(path.join(root, directory))) {
    const relative = path.relative(root, file).replaceAll('\\', '/');
    if (!/\.ios\.(?:[cm]?[jt]sx?|env)$|\/ios\/.*\.(?:swift|m|mm|h|plist)$/.test(relative)) {
      continue;
    }
    const source = fs.readFileSync(file, 'utf8');
    assert.ok(forbiddenHosts.every((host) => !source.includes(host)), `${relative} 包含 Android 埋点域名`);
  }
}
console.log('iOS 源码与环境文件域名检查通过');

const results = [];
for (const environment of environments) {
  const values = Object.fromEntries(platforms.map((platform) => [platform, loadPlatformEnvironment(environment, platform, {}, root)]));
  for (const platform of platforms) {
    const opposite = platform === 'android' ? 'ios' : 'android';
    const env = { ...process.env, ...values[platform], NODE_ENV: 'production' };
    for (const key of Object.keys(env)) {
      if (key.startsWith('EXPO_PUBLIC_')) {
        delete env[key];
      }
    }
    for (const [key, value] of Object.entries(values[platform])) {
      if (!key.startsWith('EXPO_PUBLIC_')) {
        continue;
      }
      // 埋点使用真实环境地址；其他配置使用标记，验证平台依赖没有交叉引用。
      env[key] = key === trackingKey || key === 'EXPO_PUBLIC_TRACK_DEBUG_ANDROID' || key === 'EXPO_PUBLIC_ENVIRONMENT'
        ? value
        : value.startsWith('http') ? `https://${marker(platform, key)}.invalid` : marker(platform, key);
    }
    for (const [key, value] of Object.entries(values[opposite])) {
      if (!key.startsWith('EXPO_PUBLIC_') || Object.hasOwn(values[platform], key)) {
        continue;
      }
      // 主动污染构建环境，验证 Metro 会清除异端变量。
      env[key] = key === trackingKey ? value : value.startsWith('http') ? `https://${marker(opposite, key)}.invalid` : marker(opposite, key);
    }
    if (platform === 'ios') {
      const clean = loadPlatformEnvironment(environment, platform, env, root);
      assert.equal(clean[trackingKey], undefined);
      assert.equal(clean.EXPO_PUBLIC_TRACK_DEBUG_ANDROID, undefined);
    }
    fs.mkdirSync(path.join(root, '.pushy'), { recursive: true });
    const out = fs.mkdtempSync(path.join(root, '.pushy', `isolation-${environment}-${platform}-`));
    console.log(`正在导出 ${environment}/${platform} JS 与 source map`);
    const run = spawnSync(process.execPath, [require.resolve('expo/bin/cli'), 'export', '--platform', platform, '--no-bytecode', '--no-minify', '--source-maps', '--clear', '--max-workers', '2', '--output-dir', out], { cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'] });
    if (run.error || run.status !== 0) {
      throw new Error(`${environment}/${platform} 导出失败：${run.error?.message ?? run.status}`);
    }
    const artifacts = [...files(out)].filter((file) => /\.(?:js|map|json)$/.test(file));
    const bundles = artifacts.filter((file) => file.endsWith('.js'));
    const maps = artifacts.filter((file) => file.endsWith('.map'));
    assert.ok(bundles.length > 0 && maps.length > 0, '必须同时检查 JS 和 source map');
    const bundle = bundles.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
    const expected = marker(platform, platform === 'ios' ? 'EXPO_PUBLIC_API_BASE_URL_IOS' : 'EXPO_PUBLIC_API_BASE_URL_ANDROID');
    assert.ok(bundle.includes(expected) && !bundle.includes(`envmarker_${opposite}_`), `${environment}/${platform} 变量隔离失败`);
    const ownHost = new URL(values.android[trackingKey]).hostname;
    for (const file of artifacts) {
      const content = fs.readFileSync(file, 'utf8');
      const banned = platform === 'ios' ? forbiddenHosts : forbiddenHosts.filter((host) => host !== ownHost);
      assert.ok(banned.every((host) => !content.includes(host)), `${environment}/${platform} 产物包含不应出现的埋点域名：${file}`);
      if (platform === 'ios') {
        assert.ok(!content.includes('/api/monitor/hit') && !content.includes(trackingKey), `iOS 产物包含 Android 埋点配置或请求：${file}`);
      }
    }
    const sources = maps.flatMap((file) => JSON.parse(fs.readFileSync(file, 'utf8')).sources).map((source) => source.replaceAll('\\', '/'));
    const hasAndroidTracker = sources.some((source) => source.includes('/core/tracking/') && /\.android\.tsx?$/.test(source));
    assert.equal(hasAndroidTracker, platform === 'android', `${environment}/${platform} 埋点模块平台解析失败`);
    if (platform === 'android') {
      assert.ok(bundle.includes(values.android[trackingKey]), `${environment}/Android 未注入对应的埋点地址`);
    }
    results.push({ environment, platform, output: out, bundleCount: bundles.length, sourceMapCount: maps.length });
    console.log(`${environment}/${platform} 平台依赖、域名、JS 和 source map 检查通过`);
  }
}
fs.writeFileSync(path.join(root, '.pushy', 'env-isolation-results.json'), JSON.stringify(results, null, 2));
