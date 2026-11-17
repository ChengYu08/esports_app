const { createRunOncePlugin, withAndroidManifest, withMainActivity } = require('@expo/config-plugins');

const TAG = 'with-rongcloud-android-push-click';
const MARKER = '// RongCloudPushActivity:';

const METHODS = `
  ${MARKER} 保存融云通知点击，等待首页就绪后处理
  override fun onNewIntent(intent: android.content.Intent) {
    captureRongPushIntent(intent)
    super.onNewIntent(intent)
  }

  private fun captureRongPushIntent(intent: android.content.Intent?) {
    val uri = intent?.data ?: return
    if (uri.scheme != "rong" || uri.host != packageName ||
      uri.path?.startsWith("/conversation") != true) {
      return
    }
    getSharedPreferences("rong_push", android.content.Context.MODE_PRIVATE)
      .edit().putBoolean("pending_conversation_list", true).apply()
    intent.putExtra("rong_push_click", true)
    intent.data = null
  }
`;

function withRongCloudAndroidPushClick(config) {
  config = withAndroidManifest(config, (mod) => {
    const activity = mod.modResults.manifest.application?.[0]?.activity?.find(
      (item) => item.$?.['android:name'] === '.MainActivity',
    );
    if (!activity) {
      throw new Error(`${TAG}: 找不到 MainActivity`);
    }
    activity['intent-filter'] = activity['intent-filter'] || [];
    for (const path of ['/conversation', '/conversationlist']) {
      const exists = activity['intent-filter'].some((filter) => filter.data?.some(
        (data) => data.$?.['android:scheme'] === 'rong' && data.$?.['android:pathPrefix'] === path,
      ));
      if (!exists) {
        activity['intent-filter'].push({
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          data: [{ $: { 'android:scheme': 'rong', 'android:host': '${applicationId}', 'android:pathPrefix': path } }],
        });
      }
    }
    return mod;
  });

  return withMainActivity(config, (mod) => {
    if (mod.modResults.language !== 'kt') {
      throw new Error(`${TAG}: 需要 Kotlin MainActivity`);
    }
    if (mod.modResults.contents.includes('private fun captureRongPushIntent(')) {
      return mod;
    }
    let previous = mod.modResults.contents;
    if (previous.includes(MARKER)) {
      previous = previous.replace(/\s*\/\/ RongCloudPushActivity: handle cold-start push tap\s*handlePushClickIntent\(intent\)/, '');
      previous = previous.replace(/\s*\/\/ RongCloudPushActivity: handle warm-start push tap[\s\S]*?private fun handlePushClickIntent\(intent: android\.content\.Intent\?\) \{[\s\S]*?\n  \}/, '');
      if (previous.includes(MARKER)) {
        throw new Error(`${TAG}: 无法更新旧的点击处理代码`);
      }
    }
    const source = previous.replace(
      /(override fun onCreate\(savedInstanceState: Bundle\?\) \{)/,
      '$1\n    captureRongPushIntent(intent)',
    );
    if (source === previous || /override fun onNewIntent\(/.test(source)) {
      throw new Error(`${TAG}: 无法注入 MainActivity 生命周期`);
    }
    const lastBrace = source.lastIndexOf('}');
    mod.modResults.contents = source.slice(0, lastBrace) + METHODS + source.slice(lastBrace);
    return mod;
  });
}

module.exports = createRunOncePlugin(withRongCloudAndroidPushClick, TAG, '2.0.0');
