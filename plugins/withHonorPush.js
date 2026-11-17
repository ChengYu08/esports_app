const fs = require('node:fs');
const path = require('node:path');
const {
  createRunOncePlugin,
  withAppBuildGradle,
  withDangerousMod,
  withGradleProperties,
  withProjectBuildGradle,
} = require('@expo/config-plugins');

const TAG = 'with-honor-push';
const SERVICES_FILE = 'config/push/honor/mcs-services.json';
const ASPLUGIN_VERSION = '2.0.1.301';

function readServices(projectRoot, packageName) {
  const source = path.join(projectRoot, SERVICES_FILE);
  const services = JSON.parse(fs.readFileSync(source, 'utf8'));
  if (!/^\d+$/.test(services.app_id ?? '') || services.package_name !== packageName) {
    throw new Error(`${TAG}: ${SERVICES_FILE} 的 app_id 无效或 package_name 与 Expo 配置不一致`);
  }
  if (process.env.HONOR_APPID && process.env.HONOR_APPID !== services.app_id) {
    throw new Error(`${TAG}: HONOR_APPID 与 ${SERVICES_FILE} 不一致`);
  }
  return { source, appId: services.app_id };
}

function withHonorPush(config) {
  // 配置源位于仓库内；每次 prebuild 都从同一文件获取 App ID 并复制配置。
  config = withGradleProperties(config, (mod) => {
    const { appId } = readServices(mod.modRequest.projectRoot, mod.android?.package);
    const existing = mod.modResults.find((item) => item.type === 'property' && item.key === 'HONOR_APPID');
    if (existing) {
      existing.value = appId;
    } else {
      mod.modResults.push({ type: 'property', key: 'HONOR_APPID', value: appId });
    }
    return mod;
  });

  config = withProjectBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error(`${TAG}: 需要 Groovy build.gradle`);
    }
    let contents = mod.modResults.contents;
    // 荣耀插件读取声明的 AGP 版本，无法识别 Expo 默认的无版本 classpath。
    // 使用 RN 自带版本目录，避免另行固定版本导致与 RN 升级冲突。
    if (/classpath\(['"]com\.android\.tools\.build:gradle['"]\)/.test(contents)) {
      const pluginPackage = require.resolve('@react-native/gradle-plugin/package.json', {
        paths: [mod.modRequest.projectRoot],
      });
      const catalog = fs.readFileSync(path.join(path.dirname(pluginPackage), 'gradle/libs.versions.toml'), 'utf8');
      const agpVersion = catalog.match(/^agp\s*=\s*"([\d.]+)"/m)?.[1];
      if (!agpVersion) {
        throw new Error(`${TAG}: 无法从 React Native 版本目录读取 AGP 版本`);
      }
      contents = contents.replace(
        /classpath\(['"]com\.android\.tools\.build:gradle['"]\)/,
        `classpath('com.android.tools.build:gradle:${agpVersion}')`,
      );
    }
    if (!contents.includes(`// ${TAG}: repository`)) {
      contents = contents.replace(
        /(buildscript\s*\{\s*repositories\s*\{)/,
        `$1\n    // ${TAG}: repository\n    maven { url 'https://developer.hihonor.com/repo' }`,
      );
    }
    if (!contents.includes('com.hihonor.mcs:asplugin:')) {
      contents = contents.replace(
        /(buildscript\s*\{[\s\S]*?dependencies\s*\{)/,
        `$1\n    classpath('com.hihonor.mcs:asplugin:${ASPLUGIN_VERSION}')`,
      );
    }
    if (!contents.includes(`// ${TAG}: repository`) || !contents.includes('com.hihonor.mcs:asplugin:')) {
      throw new Error(`${TAG}: 无法注入荣耀 Gradle 插件，请检查 Expo Android 模板`);
    }
    mod.modResults.contents = contents;
    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error(`${TAG}: 需要 Groovy app/build.gradle`);
    }
    if (!mod.modResults.contents.includes("apply plugin: 'com.hihonor.mcs.asplugin'")) {
      mod.modResults.contents += `\n// ${TAG}: 根据 mcs-services.json 注入荣耀服务配置\napply plugin: 'com.hihonor.mcs.asplugin'\n`;
    }
    return mod;
  });

  return withDangerousMod(config, ['android', async (mod) => {
    const { source } = readServices(mod.modRequest.projectRoot, mod.android?.package);
    const appRoot = path.join(mod.modRequest.platformProjectRoot, 'app');
    await fs.promises.mkdir(appRoot, { recursive: true });
    await fs.promises.copyFile(source, path.join(appRoot, 'mcs-services.json'));
    return mod;
  }]);
}

module.exports = createRunOncePlugin(withHonorPush, TAG, '1.0.0');
