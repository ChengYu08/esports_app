import {
  requireData,
  type AuthRequester,
} from '@/features/auth/client-auth.contract';
import type { FaceVerifyResult, FaceVerifyStartParams, FaceVerifyStartResult } from './face-verify.types';

/**
 * 人脸认证接口契约（POST + { action } 包体 + token 请求头）。
 * 任何失败/过期/重试都必须重新调 start 获取新 certifyId，不得复用。
 */
export function createFaceVerifyContract(requester: AuthRequester) {
  return {
    async faceVerifyStart(token: string, params: FaceVerifyStartParams) {
      return requireData(
        await requester<FaceVerifyStartResult>('/client/v1/user/face/enroll/start', {
          method: 'POST',
          token,
          body: {
            action: {
              metaInfo: params.metaInfo,
              businessScene: params.businessScene ?? 'ACTIVITY',
              clientType: params.clientType ?? 'ANDROID',
            },
          },
        }),
      );
    },
    async faceVerifyResult(token: string, certifyId: string) {
      return requireData(
        await requester<FaceVerifyResult>('/client/v1/user/face/enroll/result', {
          method: 'POST',
          token,
          body: { action: { certifyId } },
        }),
      );
    },
  };
}
