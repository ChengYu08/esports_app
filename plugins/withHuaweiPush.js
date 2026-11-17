const fs = require('node:fs');
const path = require('node:path');
const {
  createRunOncePlugin,
  withAppBuildGradle,
  withDangerousMod,
  withProjectBuildGradle,
} = require('@expo/config-plugins');

const TAG = 'with-huawei-push';
const SERVICES_FILE = 'config/push/huawei/agconnect-services.json';
const AGCP_VERSION = '1.9.1.300';

function readServices(projectRoot, packageName) {
  const source = path.join(projectRoot, SERVICES_FILE);
  const services = JSON.parse(fs.readFileSync(source, 'utf8'));
  if (!services.client?.app_id || services.client.package_name !== packageName) {
    throw new Error(`${TAG}: ${SERVICES_FILE} 的 app_id 无效或包名与 Expo 配置不一致`);
  }
  return source;
}

function withHuaweiPush(config) {
  config = withProjectBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error(`${TAG}: 需要 Groovy build.gradle`);
    }
    let contents = mod.modResults.contents;
    if (!contents.includes(`// ${TAG}: repository`)) {
      contents = contents.replace(
        /(buildscript\s*\{\s*repositories\s*\{)/,
        `$1\n    // ${TAG}: repository\n    maven { url 'https://developer.huawei.com/repo/' }`,
      );
    }
    if (!contents.includes('com.huawei.agconnect:agcp:')) {
      contents = contents.replace(
        /(buildscript\s*\{[\s\S]*?dependencies\s*\{)/,
        `$1\n    classpath('com.huawei.agconnect:agcp:${AGCP_VERSION}')`,
      );
    }
    if (!contents.includes(`// ${TAG}: repository`) || !contents.includes('com.huawei.agconnect:agcp:')) {
      throw new Error(`${TAG}: 无法注入华为 Gradle 插件，请检查 Expo Android 模板`);
    }
    mod.modResults.contents = contents;
    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error(`${TAG}: 需要 Groovy app/build.gradle`);
    }
    if (!mod.modResults.contents.includes("apply plugin: 'com.huawei.agconnect'")) {
      mod.modResults.contents += `\n// ${TAG}: 注入华为应用配置\napply plugin: 'com.huawei.agconnect'\n`;
    }
    return mod;
  });

  return withDangerousMod(config, ['android', async (mod) => {
    const source = readServices(mod.modRequest.projectRoot, mod.android?.package);
    const appRoot = path.join(mod.modRequest.platformProjectRoot, 'app');
    await fs.promises.mkdir(appRoot, { recursive: true });
    await fs.promises.copyFile(source, path.join(appRoot, 'agconnect-services.json'));
    return mod;
  }]);
}

module.exports = createRunOncePlugin(withHuaweiPush, TAG, '1.0.0');
