const { AndroidConfig, createRunOncePlugin, withAndroidManifest } = require('@expo/config-plugins');

const TAG = 'oaid-allow-backup';
const REPLACE_ATTR = 'tools:replace';
const ALLOW_BACKUP_ATTR = 'android:allowBackup';

/**
 * 关闭 allowBackup，降低 adb backup / 自动备份泄露本地数据风险。
 * 同时 tools:replace，避免与 oaid_sdk（allowBackup=false）等库合并冲突。
 */
function withOaidAllowBackup(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    if (!manifest.$) {
      manifest.$ = {};
    }
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    if (!application.$) {
      application.$ = {};
    }

    application.$[ALLOW_BACKUP_ATTR] = 'false';

    const existing = application.$[REPLACE_ATTR];
    if (!existing) {
      application.$[REPLACE_ATTR] = ALLOW_BACKUP_ATTR;
      return mod;
    }

    const parts = existing
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (!parts.includes(ALLOW_BACKUP_ATTR)) {
      parts.push(ALLOW_BACKUP_ATTR);
      application.$[REPLACE_ATTR] = parts.join(',');
    }
    return mod;
  });
}

module.exports = createRunOncePlugin(withOaidAllowBackup, TAG, '1.0.0');
