const { createRunOncePlugin, withGradleProperties } = require('@expo/config-plugins');

const TAG = 'android-override-path-check';

function withAndroidOverridePathCheck(config) {
  return withGradleProperties(config, (config) => {
    const existing = config.modResults.find((p) => p.key === 'android.overridePathCheck');
    if (existing) {
      existing.value = 'true';
    } else {
      config.modResults.push({ type: 'property', key: 'android.overridePathCheck', value: 'true' });
    }
    return config;
  });
}

module.exports = createRunOncePlugin(withAndroidOverridePathCheck, TAG, '1.0.0');
