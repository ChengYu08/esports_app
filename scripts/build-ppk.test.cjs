const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Buffer } = require('node:buffer');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { inspectAsyncArrows, checkBundle } = require('./check-ota-async-arrows.cjs');
const { parseArgs, buildEnvironment, metroArgs, readHbcVersion } = require('./build_ppk.cjs');

test('拒绝默认值、解构、rest，覆盖嵌套函数及 minifier 生成的登录函数', () => {
  const source = `
    const login = { exchangeIdToken: async (token, way = 'SMS_CODE') => (await request(token, way)).success };
    const nested = async (value) => { const inner = async ({ id }) => id; return inner(value); };
    const array = async ([first]) => first;
    const rest = async (...args) => args;
  `;
  const result = inspectAsyncArrows(source);
  assert.equal(result.arrowCount, 5);
  assert.equal(result.unsafeCount, 4);
  assert.deepEqual(new Set(result.violations.flatMap((item) => item.reasons)), new Set(['默认参数', '解构参数', 'rest 参数']));
  assert.ok(result.violations.every((item) => item.line > 0 && item.column > 0));
});

test('允许 async 普通方法、简单参数箭头与同步箭头，忽略字符串和注释中的伪代码', () => {
  const result = inspectAsyncArrows(`
    const api = { async login(token, way = 'SMS_CODE') { return request(token, way); } };
    const safe = async (token) => { const way = 'SMS_CODE'; return request(token, way); };
    const sync = ({ id } = {}) => id;
    const text = "async (x = 1) => x";
    // async (...args) => args
  `);
  assert.equal(result.arrowCount, 1);
  assert.equal(result.unsafeCount, 0);
});

test('解析错误、危险文件直接失败，不把检查失败视作通过', (t) => {
  assert.throws(() => inspectAsyncArrows('const broken = async (x ='), /无法解析 JS/);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ppk-guard-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'bundle.js');
  fs.writeFileSync(file, "const run = async (secret = 'do-not-print-this-value') => secret;");
  assert.throws(() => checkBundle(file), (error) => {
    assert.match(error.message, /已中止 Hermes 编译/);
    assert.doesNotMatch(error.message, /do-not-print-this-value/);
    return true;
  });
});

test('仅接受 prod/test，禁止覆写 minify、发布参数与历史基线', () => {
  assert.equal(parseArgs([]).environment, 'prod');
  assert.equal(parseArgs(['--env', 'test']).environment, 'test');
  assert.equal(parseArgs(['--help']).help, true);
  for (const args of [['--minify', 'true'], ['--publish'], ['--name', 'release'], ['--env', 'unknown'], ['--env'], ['--hermesBase', 'old.apk']]) {
    assert.throws(() => parseArgs(args), /不支持的参数/);
  }
  const args = metroArgs('expo-cli', 'payload', 'bundle.map');
  assert.equal(args[args.indexOf('--minify') + 1], 'false');
  assert.equal(args[args.indexOf('--dev') + 1], 'false');
});

test('测试接口也使用 release 构建，隔离 shell 和 dotenv 覆盖且不改写本地文件', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ppk-env-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.mkdirSync(path.join(folder, 'config/env'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'config/env/development.common.env'), 'EXPO_PUBLIC_ENVIRONMENT=development\n');
  fs.writeFileSync(path.join(folder, 'config/env/development.android.env'), 'EXPO_PUBLIC_API_BASE_URL_ANDROID="https://test.invalid"\n');
  fs.writeFileSync(path.join(folder, 'config/env/development.ios.env'), 'EXPO_PUBLIC_IOS_ONLY=ios-value\n');
  fs.writeFileSync(path.join(folder, '.env.development.local'), 'local-stays-unchanged');
  const inherited = { NODE_ENV: 'development', EXPO_PUBLIC_API_BASE_URL_ANDROID: 'wrong', EXPO_PUBLIC_STALE: 'wrong', KEEP: 'yes' };
  const env = buildEnvironment('test', inherited, folder);
  assert.equal(env.NODE_ENV, 'production');
  assert.equal(env.EXPO_PUBLIC_API_BASE_URL_ANDROID, 'https://test.invalid');
  assert.equal(env.EXPO_PUBLIC_ENVIRONMENT, 'development');
  assert.equal(env.EXPO_PUBLIC_STALE, undefined);
  assert.equal(env.IGNORED, undefined);
  assert.equal(env.KEEP, 'yes');
  assert.equal(env.EXPO_NO_DOTENV, '1');
  assert.equal(env.EXPO_PUBLIC_IOS_ONLY, undefined);
  assert.equal(inherited.EXPO_PUBLIC_STALE, 'wrong');
  assert.equal(fs.readFileSync(path.join(folder, '.env.development.local'), 'utf8'), 'local-stays-unchanged');
});

test('Hermes 编译输出必须是真实 HBC，不能把 JS 或截断文件作为成功产物', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ppk-hbc-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'index.bundlejs');
  fs.writeFileSync(file, 'console.log("not bytecode")');
  assert.throws(() => readHbcVersion(file), /不是 Hermes 字节码/);
  fs.writeFileSync(file, Buffer.from('c61fbc03', 'hex'));
  assert.throws(() => readHbcVersion(file), /不是 Hermes 字节码/);
  const header = Buffer.alloc(12);
  Buffer.from('c61fbc03c103191f', 'hex').copy(header);
  header.writeUInt32LE(98, 8);
  fs.writeFileSync(file, header);
  assert.equal(readHbcVersion(file), 98);
});

test('帮助与非法参数可从其他工作目录运行，均不触发打包', () => {
  const script = path.join(path.dirname(module.filename), 'build_ppk.cjs');
  const help = spawnSync(process.execPath, [script, '--help'], { cwd: os.tmpdir(), encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /minify=false/);
  const invalid = spawnSync(process.execPath, [script, '--publish'], { cwd: os.tmpdir(), encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /脚本不支持上传/);
});
