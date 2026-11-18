#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Buffer } = require('node:buffer');
const { parseEnv } = require('node:util');
const { spawn, spawnSync } = require('node:child_process');
const { checkBundle } = require('./check-ota-async-arrows.cjs');

const root = path.resolve(path.dirname(module.filename), '..');
const environmentFiles = { prod: '.env.production', test: '.env.development' };

function parseArgs(args) {
  let environment = 'prod';
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if ((argument === '--help' || argument === '-h') && args.length === 1) {
      return { help: true };
    }
    if (argument === '--env' && Object.hasOwn(environmentFiles, args[index + 1])) {
      environment = args[index + 1];
      index += 1;
    } else {
      throw new Error(`不支持的参数：${argument}。用法：npm run build:ppk -- [--env prod|test]；minify 固定为 false，脚本不支持上传。`);
    }
  }
  return { environment };
}

/** 仅影响本次子进程，不改写本地 dotenv 文件，不接受残留的 EXPO_PUBLIC_* 覆盖。 */
function buildEnvironment(environment, inherited = process.env, projectRoot = root) {
  if (typeof parseEnv !== 'function') {
    throw new Error('PPK 构建需要 Node.js 22 或更高版本。');
  }
  const values = parseEnv(fs.readFileSync(path.join(projectRoot, environmentFiles[environment]), 'utf8'));
  const env = { ...inherited, NODE_ENV: 'production', __EXPO_ENV_LOADED: '[]' };
  for (const key of Object.keys(env)) {
    if (key.startsWith('EXPO_PUBLIC_')) {
      delete env[key];
    }
  }
  for (const [key, value] of Object.entries(values)) {
    if (key.startsWith('EXPO_PUBLIC_')) {
      env[key] = value;
    }
  }
  return env;
}

/** 使用当前 Node/npm 的全局安装位置，兼容 Windows、macOS、Linux 和 nvm。 */
function resolvePushyTools() {
  const npmCli = process.env.npm_execpath;
  const useNpmCli = npmCli && path.basename(npmCli) === 'npm-cli.js';
  const result = spawnSync(
    useNpmCli ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm',
    useNpmCli ? [npmCli, 'root', '-g'] : ['root', '-g'],
    { cwd: root, encoding: 'utf8', shell: !useNpmCli && process.platform === 'win32' },
  );
  if (result.error || result.status !== 0 || !result.stdout.trim()) {
    throw new Error('无法定位全局 npm 目录，请确认 Node/npm 和全局 react-native-update-cli 已安装。');
  }
  const cliRoot = path.join(result.stdout.trim(), 'react-native-update-cli');
  try {
    const runner = require(path.join(cliRoot, 'lib/bundle-runner.js'));
    const packer = require(path.join(cliRoot, 'lib/bundle-pack.js'));
    if (typeof runner.resolveExpoCli !== 'function' || typeof runner.compileHermesByteCode !== 'function' || typeof packer.packBundle !== 'function') {
      throw new Error('缺少本地构建接口');
    }
    return { ...runner, ...packer, version: require(path.join(cliRoot, 'package.json')).version };
  } catch (error) {
    throw new Error(`全局 react-native-update-cli 不支持此构建入口：${error.message}。请使用项目文档验证过的 CLI 版本；不要回退到默认 pushy bundle。`);
  }
}

function runNode(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`构建子进程失败：${signal || code}`));
      }
    });
  });
}

function metroArgs(cliPath, payload, sourcemap) {
  return [cliPath, 'export:embed', '--platform', 'android', '--entry-file', 'index.js', '--dev', 'false', '--minify', 'false', '--reset-cache', '--bundle-output', path.join(payload, 'index.bundlejs'), '--assets-dest', payload, '--sourcemap-output', sourcemap];
}

function readHbcVersion(filename) {
  const descriptor = fs.openSync(filename, 'r');
  const header = Buffer.alloc(12);
  try {
    if (fs.readSync(descriptor, header, 0, header.length, 0) !== header.length || !header.subarray(0, 8).equals(Buffer.from('c61fbc03c103191f', 'hex'))) {
      throw new Error('输出不是 Hermes 字节码，禁止生成 PPK。');
    }
    return header.readUInt32LE(8);
  } finally {
    fs.closeSync(descriptor);
  }
}

function gitValue(args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return result.status === 0 ? result.stdout.trim() : null;
}

function sha256(filename) {
  return crypto.createHash('sha256').update(fs.readFileSync(filename)).digest('hex');
}

async function build(environment) {
  // CLI 的编译器查找与 source map 合成以 cwd 为准，始终固定到仓库根目录。
  process.chdir(root);
  const env = buildEnvironment(environment);
  const tools = resolvePushyTools();
  const expoPackage = require('expo/package.json');
  const rnPackage = require('react-native/package.json');
  const compilerPackage = require(require.resolve('hermes-compiler/package.json', { paths: [path.dirname(require.resolve('react-native/package.json'))] }));
  const versionSource = fs.readFileSync(path.join(root, 'src/features/ota/rn-bundle-version.ts'), 'utf8');
  const bundleVersion = versionSource.match(/export\s+const\s+RN_BUNDLE_VERSION\s*=\s*(\d+)\s*;/)?.[1];
  if (!bundleVersion) {
    throw new Error('RN_BUNDLE_VERSION 必须是显式非负整数；请在打包前手动确认版号。');
  }
  const stamp = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date()).replace(/\D/g, '');
  const workRoot = path.join(root, '.pushy/local-builds');
  const outputRoot = path.join(root, '.pushy/output');
  fs.mkdirSync(workRoot, { recursive: true });
  fs.mkdirSync(outputRoot, { recursive: true });
  // 每次使用独立目录，无需递归清理旧目录，也不会打入上次残留的资源。
  const work = fs.mkdtempSync(path.join(workRoot, `android-${environment}-${stamp}-`));
  const payload = path.join(work, 'payload');
  fs.mkdirSync(payload);
  const bundleName = 'index.bundlejs';
  const bundle = path.join(payload, bundleName);
  const sourcemap = `${bundle}.map`;
  const output = path.join(outputRoot, `${path.basename(work)}.ppk`);
  console.log(`[ppk] Android Release / env=${environment} / RN_BUNDLE_VERSION=${bundleVersion} / Metro minify=false / Hermes -O / base=none`);
  console.log(`[ppk] Node=${process.version} Expo=${expoPackage.version} RN=${rnPackage.version} Hermes compiler=${compilerPackage.version} Pushy CLI=${tools.version}`);
  await runNode(metroArgs(tools.resolveExpoCli(root).cliPath, payload, sourcemap), env);
  // 检查导出的最终 JS；发现危险语法立即退出，不能继续编译或打包。
  const syntax = checkBundle(bundle);
  fs.copyFileSync(bundle, path.join(work, 'metro.android.js'));
  const result = await tools.compileHermesByteCode({
    bundleName,
    outputFolder: payload,
    sourcemapOutput: sourcemap,
    shouldCleanSourcemap: true,
    baseRequest: { option: 'none', verify: true },
  });
  const bytecodeVersion = readHbcVersion(bundle);
  if (!fs.existsSync(sourcemap)) {
    throw new Error('缺少合成后的 source map，已停止打包。');
  }
  await tools.packBundle(payload, output, bundleName);
  const finalMap = `${output}.map`;
  fs.copyFileSync(sourcemap, finalMap);
  const manifest = {
    schema: 1,
    builtAt: new Date().toISOString(),
    platform: 'android',
    environment,
    dev: false,
    metroMinify: false,
    hermesOptimize: true,
    hermesBase: 'none',
    hermesBaseOutcome: result.outcome,
    bytecodeVersion,
    rnBundleVersion: Number(bundleVersion),
    commit: gitValue(['rev-parse', 'HEAD']),
    dirty: gitValue(['status', '--porcelain']) !== '',
    versions: { node: process.version, expo: expoPackage.version, reactNative: rnPackage.version, hermesCompiler: compilerPackage.version, pushyCli: tools.version },
    asyncArrowCheck: { checked: syntax.arrowCount, unsafe: syntax.unsafeCount },
    files: { ppk: path.basename(output), sourceMap: path.basename(finalMap), sha256: sha256(output), bundleSha256: sha256(bundle) },
  };
  fs.writeFileSync(`${output}.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`[ppk] PPK：${output}`);
  console.log(`[ppk] Source map：${finalMap}`);
  console.log(`[ppk] 构建记录：${output}.json`);
  console.log('[ppk] 仅完成本地构建，未上传、未绑定基线、未修改业务版号或远端配置。');
  return { output, finalMap, manifest };
}

if (require.main === module) {
  Promise.resolve().then(() => {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      console.log('用法：npm run build:ppk -- [--env prod|test]\n默认 prod；固定 Android Release、minify=false；仅构建，不上传、不修改 RN_BUNDLE_VERSION。');
      return;
    }
    return build(options.environment);
  }).catch((error) => {
    console.error(`[ppk] ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, buildEnvironment, metroArgs, readHbcVersion };
