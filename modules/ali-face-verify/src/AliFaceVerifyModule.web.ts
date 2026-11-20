import { registerWebModule, NativeModule } from 'expo';

import { AliFaceVerifyOptions, AliFaceVerifyResult } from './AliFaceVerify.Types';

class AliFaceVerifyModule extends NativeModule<Record<string, never>> {
  install(): Promise<boolean> {
    return Promise.reject(new Error('当前环境不支持人脸验证'));
  }
  getMetaInfo(): Promise<string> {
    return Promise.reject(new Error('当前环境不支持人脸验证'));
  }
  verifyFace(_certifyId: string, _options?: AliFaceVerifyOptions): Promise<AliFaceVerifyResult> {
    return Promise.reject(new Error('当前环境不支持人脸验证'));
  }
}

export default registerWebModule(AliFaceVerifyModule, 'AliFaceVerifyModule');
