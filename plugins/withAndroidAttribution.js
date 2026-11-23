const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withAppBuildGradle, withDangerousMod } = require('@expo/config-plugins');

module.exports = function withAndroidAttribution(config) {
  config = withAppBuildGradle(config, (mod) => {
    const marker = '// with-android-attribution';
    if (!mod.modResults.contents.includes(marker)) {
      mod.modResults.contents += `\n${marker}\nandroid.defaultConfig.manifestPlaceholders.pzdjChannel = findProperty('PZ_CHANNEL') ?: ''\n`;
    }
    return mod;
  });
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application[0];
    app.$['android:networkSecurityConfig'] = '@xml/attribution_network_security_config';
    app['meta-data'] = (app['meta-data'] || []).filter((item) => item.$['android:name'] !== 'PZ_CHANNEL');
    app['meta-data'].push({ $: { 'android:name': 'PZ_CHANNEL', 'android:value': '${pzdjChannel}' } });
    return mod;
  });
  return withDangerousMod(config, ['android', (mod) => {
    const root = mod.modRequest.platformProjectRoot;
    const writeConfig = (sourceSet, contents) => {
      const dir = path.join(root, 'app', 'src', sourceSet, 'res', 'xml');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'attribution_network_security_config.xml'), contents);
    };
    writeConfig('main', `<?xml version="1.0" encoding="utf-8"?>\n<network-security-config>\n  <domain-config cleartextTrafficPermitted="true">\n    <domain includeSubdomains="false">api.yingbowl.com</domain>\n  </domain-config>\n</network-security-config>\n`);
    // 开发包允许连接 Metro 的本机、模拟器及局域网地址。
    const debugConfig = `<?xml version="1.0" encoding="utf-8"?>\n<network-security-config>\n  <base-config cleartextTrafficPermitted="true" />\n</network-security-config>\n`;
    writeConfig('debug', debugConfig);
    writeConfig('debugOptimized', debugConfig);
    return mod;
  }]);
};
