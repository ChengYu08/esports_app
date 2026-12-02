const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');

const pluginPath = require.resolve('../plugins/withCarrierAuthLibs.js');
const sandbox = {
  module: { exports: {} },
  require(name) {
    assert.equal(name, 'expo/config-plugins');
    return { withProjectBuildGradle: (config, action) => action(config) };
  },
};
vm.runInNewContext(fs.readFileSync(pluginPath, 'utf8'), sandbox, { filename: pluginPath });
const applyPlugin = sandbox.module.exports;

const template = `buildscript {
  repositories {
    mavenCentral()
  }
}
allprojects {
  repositories {
    mavenCentral()
  }
}`;

function config(contents = template, language = 'groovy') {
  return { modResults: { contents, language } };
}

test('将本地 AAR 仓库注入 allprojects，避免落入 buildscript', () => {
  const result = applyPlugin(config()).modResults.contents;
  const [buildscript, allprojects] = result.split('allprojects');

  assert.doesNotMatch(buildscript, /flatDir/);
  assert.match(allprojects, /flatDir \{ dirs "\$rootDir\/\.\.\/modules\/carrier-auth\/android\/libs" \}/);
});

test('重复 prebuild 不重复注册仓库', () => {
  const first = applyPlugin(config());
  const contents = first.modResults.contents;

  assert.equal(applyPlugin(first).modResults.contents, contents);
  assert.equal((contents.match(/flatDir/g) || []).length, 1);
});

test('不支持的构建脚本格式明确报错', () => {
  assert.throws(() => applyPlugin(config(template, 'kotlin')), /仅支持 Groovy/);
});

test('仅有 buildscript 锚点时拒绝写入错误位置', () => {
  assert.throws(
    () => applyPlugin(config('buildscript {\n  repositories {\n    mavenCentral()\n  }\n}')),
    /未找到 allprojects/,
  );
});
