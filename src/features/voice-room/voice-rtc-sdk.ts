import { Platform } from 'react-native';

import { env } from '@/core/config/env';

export type AgoraModule = typeof import('react-native-agora');

/**
 * 懒加载声网 SDK：Web 端、未配置 App ID 或原生模块不可用时返回 null，
 * 由调用方按「当前设备语音不可用」处理，不影响页面其它功能。
 */
export function loadAgoraModule(appId = env.agoraAppId) {
  if (Platform.OS === 'web' || !appId) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-agora') as AgoraModule;
  } catch {
    return null;
  }
}
