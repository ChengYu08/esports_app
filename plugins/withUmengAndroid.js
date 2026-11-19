const fs = require('node:fs');
const path = require('node:path');
const { withAppBuildGradle, withProjectBuildGradle, withAndroidManifest, withMainApplication, withDangerousMod } = require('@expo/config-plugins');

const marker = 'with-umeng-android';
const init = `    // with-umeng-android: 用户同意隐私政策后初始化
    UmengConsentHook.initializer = {
      UMConfigure.preInit(this, "6afd6d2d6545637cd66ff42d", null)
      UMConfigure.submitPolicyGrantResult(this, true)
      val bundle = Bundle().apply {
        putBoolean(UMCrash.KEY_ENABLE_CRASH_JAVA, true)
        putBoolean(UMCrash.KEY_ENABLE_CRASH_NATIVE, true)
        putBoolean(UMCrash.KEY_ENABLE_ANR, true)
        putBoolean(UMCrash.KEY_ENABLE_PA, true)
        putBoolean(UMCrash.KEY_ENABLE_LAUNCH, true)
        putBoolean(UMCrash.KEY_ENABLE_MEM, true)
        putBoolean(UMCrash.KEY_ENABLE_NET, true)
        putBoolean(UMCrash.KEY_ENABLE_PAGE, true)
        putBoolean(UMCrash.KEY_ENABLE_POWER, true)
        putBoolean(UMCrash.KEY_ENABLE_CODE_LOG, true)
        putBoolean(UMCrash.KEY_ENABLE_MEMLEAK, true)
        putLong(UMCrash.KEY_PA_TIMEOUT_TIME, 2000L)
      }
      UMCrash.initConfig(bundle)
      UMConfigure.init(this, "6afd6d2d6545637cd66ff42d", null, UMConfigure.DEVICE_TYPE_PHONE, null)
    }
    if (PrivacyConsentState.isAccepted(this)) {
      UmengConsentHook.tryInit()
    }
`;

module.exports = function withUmengAndroid(config) {
  config = withProjectBuildGradle(config, mod => {
    if (!mod.modResults.contents.includes('com.umeng.umsdk:apm-plugin:')) {
      mod.modResults.contents = mod.modResults.contents.replace(/(buildscript\s*\{[\s\S]*?dependencies\s*\{)/, '$1\n    classpath "com.umeng.umsdk:apm-plugin:2.0.0"');
    }
    return mod;
  });
  config = withAppBuildGradle(config, mod => {
    if (!mod.modResults.contents.includes(`// ${marker}: gradle`)) {
      mod.modResults.contents += `\n// ${marker}: gradle\napply plugin: 'com.efs.sdk.plugin'\nefs {\n    enable = true\n    whiteList = ["com.esportsapp.apps"]\n    blackList = []\n}\nandroid.defaultConfig.manifestPlaceholders.umengChannel = findProperty('UMENG_CHANNEL') ?: 'pzdj'\ndependencies {\n    implementation 'com.umeng.umsdk:common:10.0.1'\n    implementation 'com.umeng.umsdk:asms:1.8.7.2'\n    implementation 'com.umeng.umsdk:apm:2.1.0'\n}\n`;
    }
    return mod;
  });
  config = withAndroidManifest(config, mod => {
    const manifest = mod.modResults.manifest;
    const app = manifest.application[0];
    app['meta-data'] = (app['meta-data'] || []).filter(item => item.$['android:name'] !== 'UMENG_CHANNEL');
    app['meta-data'].push({ $: { 'android:name': 'UMENG_CHANNEL', 'android:value': '${umengChannel}' } });
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    for (const name of ['android.permission.ACCESS_NETWORK_STATE', 'android.permission.ACCESS_WIFI_STATE']) {
      if (!manifest['uses-permission'].some(item => item.$['android:name'] === name)) {
        manifest['uses-permission'].push({ $: { 'android:name': name } });
      }
    }
    return mod;
  });
  config = withMainApplication(config, mod => {
    if (mod.modResults.language !== 'kt') {
      throw new Error('友盟接入需要 Kotlin MainApplication');
    }
    if (!mod.modResults.contents.includes(marker)) {
      const imports = ['import android.os.Bundle', 'import com.umeng.commonsdk.UMConfigure', 'import com.umeng.umcrash.UMCrash', 'import expo.modules.app.toolkit.UmengConsentHook'];
      for (const line of imports) {
        if (!mod.modResults.contents.includes(line)) {
          mod.modResults.contents = mod.modResults.contents.replace(/(package [^\n]+\n)/, `$1${line}\n`);
        }
      }
      const pattern = /(override fun onCreate\(\) \{\s*super\.onCreate\(\)\s*\n)/;
      if (!pattern.test(mod.modResults.contents)) {
        throw new Error('无法定位 MainApplication.onCreate');
      }
      mod.modResults.contents = mod.modResults.contents.replace(pattern, `$1${init}`);
    }
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const file = path.join(mod.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
    const rules = `\n# ${marker}\n-keep class com.umeng.** {*;}\n-keep class org.repackage.** {*;}\n-keep class com.uyumao.** {*;}\n-keep class com.uc.** {*;}\n-keep class com.efs.** {*;}\n-keepclassmembers class * { public <init>(org.json.JSONObject); }\n-keepclassmembers enum * { public static **[] values(); public static ** valueOf(java.lang.String); }\n`;
    const current = fs.readFileSync(file, 'utf8');
    if (!current.includes(`# ${marker}`)) {
      fs.writeFileSync(file, current + rules);
    }
    return mod;
  }]);
};
