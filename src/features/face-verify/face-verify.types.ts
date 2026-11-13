export type FaceVerifyStatus = 'INIT' | 'PASSED' | 'FAILED' | 'EXPIRED';

export type FaceVerifyStartResult = {
  certifyId: string;
  /** Android 用 certifyId 走 App SDK，不依赖 certifyUrl */
  certifyUrl?: string | null;
  clientType?: string;
  status: FaceVerifyStatus;
};

export type FaceVerifyResult = {
  status: FaceVerifyStatus;
  /** 服务端已映射阿里云 SubCode，文案直接展示 message，客户端不维护另一套映射 */
  subCode?: string | null;
  message?: string | null;
};

export type FaceVerifyStartParams = {
  /** 原生 SDK getMetaInfo() 返回的设备指纹字符串 */
  metaInfo: string;
  businessScene?: string;
  clientType?: 'ANDROID' | 'IOS';
};
