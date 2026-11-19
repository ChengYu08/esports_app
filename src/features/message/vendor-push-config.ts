import type { RCIMIWMessagePushOptions } from '@rongcloud/react-native-im-wrapper';

// 小米模板 M22652 需在融云控制台配置，当前 RN SDK 不支持逐条设置小米模板。
export function createPrivateChatPushOptions(): RCIMIWMessagePushOptions {
  // 在创建推送配置时加载，避免提前初始化融云原生模块。
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { RCIMIWVIVOPushType } = require('@rongcloud/react-native-im-wrapper') as typeof import('@rongcloud/react-native-im-wrapper');
  return {
    androidPushOptions: {
      // channelIdMi: '166163',
      channelIdOPPO: 'push_oplus_category_service',
      pushTypeVIVO: RCIMIWVIVOPushType.SYSTEM,
      categoryVivo: 'IM',
    },
  };
}
