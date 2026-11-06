import { NativeModule, requireOptionalNativeModule } from 'expo';

import { AliFaceVerifyOptions, AliFaceVerifyResult } from './AliFaceVerify.Types';

declare class AliFaceVerifyModule extends NativeModule<Record<string, never>> {
  /** 初始化 SDK，必须在用户同意隐私政策后调用；幂等，失败返回 false 可重试 */
  install(): Promise<boolean>;
  /** 获取设备指纹字符串，给服务端调 InitFaceVerify 换 certifyId */
  getMetaInfo(): Promise<string>;
  /** 拉起刷脸；结果（含失败/取消）通过 resolve 返回，不 reject */
  verifyFace(certifyId: string, options?: AliFaceVerifyOptions): Promise<AliFaceVerifyResult>;
}

// Expo Go 不包含该 App 专属原生模块，保持可空以便在开发构建前给出说明而不是崩溃。
export default requireOptionalNativeModule<AliFaceVerifyModule>('AliFaceVerify');
