import { NativeModule, requireOptionalNativeModule } from "expo";

type ExpoAppToolkitEvents = {
  onRongPushClick: () => void;
  onOaidCertificateStatus: (event: OaidCertificateStatus) => void;
};

export type OaidCertificateStatus = {
  status: string;
  source: string;
  version: number;
  reason: string;
  cleared: boolean;
};

export type OaidCertificateState = {
  applicationId: string;
  assetsCertVersion: number;
  localCertVersion: number;
  storedCertVersion: number;
  storedCertMd5: string;
  failedCertVersion: number;
  failedCertMd5: string;
  initializationStatus: string;
  initializationSource: string;
  initializationVersion: number;
  initializationReason: string;
  certificateCleared: boolean;
};

declare class ExpoAppToolkitModule extends NativeModule<ExpoAppToolkitEvents> {
  /** Android 8+ 读取"安装未知应用"授权状态；低版本系统返回 true */
  canRequestPackageInstalls(): boolean;
  /** 流式计算本地文件 MD5，返回小写 32 位 hex；文件不存在时抛错 */
  md5File(uri: string): Promise<string>;
  /** 隐私同意后获取 OAID，依次使用 MSA、友盟和持久化兜底标识 */
  getOAID(): Promise<string>;
  /** 隐私同意后读取 Android ID */
  getAndroidId?(): Promise<string>;
  /** 隐私同意后读取 WebView 默认 UA */
  getWebViewUserAgent?(): Promise<string>;
  /** 隐私同意后读取 Android 安装包信息 */
  getAttributionAppInfo?(): Promise<{ packageName: string; versionCode: number; versionName: string; firstInstallTime: number; lastUpdateTime?: number }>;
  /** 隐私同意后读取 Android Manifest 中的 PZ_CHANNEL */
  getPzChannel?(): Promise<string>;
  /** 获取内置证书与本地动态证书版本 */
  getOaidCertificateState(): OaidCertificateState;
  /** 校验并安装本地证书，供下次冷启动使用 */
  installOaidCertificate(
    applicationId: string,
    certVersion: number,
    fileUri: string,
    md5: string,
    fileName: string,
  ): Promise<boolean>;
  clearOaidCertificate(version: number, md5: string): Promise<boolean>;
  /** 记录隐私政策已同意并触发融云/厂商推送 SDK 初始化；仅在用户同意后调用，进程内幂等 */
  markPrivacyConsentAccepted(): void;
  /** 读取并清除待处理的融云通知点击 */
  consumeRongPushClick(): boolean;
  /** 清除融云离线推送通知，不修改应用内未读数 */
  clearRongPushNotifications?(): Promise<void>;
  /** 清除 Android 通知栏中本应用可撤销的通知 */
  clearAllNotifications?(): Promise<void>;
}

// Expo Go / 未重新 prebuild 的构建中不存在，保持 nullable 由调用方回退
export default requireOptionalNativeModule<ExpoAppToolkitModule>(
  "ExpoAppToolkit",
);
