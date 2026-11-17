import type { RCIMIWMessagePushOptions } from '@rongcloud/react-native-im-wrapper';

// 小米模板 M22652 需在融云控制台配置，当前 RN SDK 不支持逐条设置小米模板。
export function createPrivateChatPushOptions(): RCIMIWMessagePushOptions {
  return {
    androidPushOptions: {
      channelIdMi: '166163',
      channelIdOPPO: 'push_oplus_category_service',
    },
  };
}
