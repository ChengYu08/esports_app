import { secureStorage } from '@/core/storage/storage';
import { Platform } from 'react-native';
import ExpoAppToolkit from '../../../modules/expo-app-toolkit';
import {
  clearPersistedAuthSession,
  readPersistedAuthSession,
  savePersistedAuthSession,
  type PersistedAuthSession,
} from './session-contract';

export type AuthSession = PersistedAuthSession;

let cachedInstallIdentity: string | undefined;

async function getInstallIdentity(): Promise<string | undefined> {
  if (cachedInstallIdentity) {
    return cachedInstallIdentity;
  }
  if (Platform.OS !== 'android' || !ExpoAppToolkit?.getAttributionAppInfo) {
    return undefined;
  }
  try {
    const info = await ExpoAppToolkit.getAttributionAppInfo();
    if (typeof info.lastUpdateTime === 'number' && info.lastUpdateTime > 0) {
      cachedInstallIdentity = `android:${info.lastUpdateTime}`;
      return cachedInstallIdentity;
    }
  } catch {
    // 旧原生包或系统读取失败时保留既有登录流程。
  }
  return undefined;
}

export const readAuthSession = async () => readPersistedAuthSession(secureStorage, await getInstallIdentity());
export const saveAuthSession = async (session: AuthSession) => {
  const installIdentity = await getInstallIdentity();
  await savePersistedAuthSession(installIdentity ? { ...session, installIdentity } : session, secureStorage);
};
export const clearAuthSession = () => clearPersistedAuthSession(secureStorage);
