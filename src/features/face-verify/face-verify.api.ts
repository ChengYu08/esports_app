import { apiClient, type RequestOptions } from '@/core/network/api-client';
import { type AuthRequester, type ClientApiResponse } from '@/features/auth/client-auth.contract';
import { createFaceVerifyContract } from './face-verify.contract';

const request: AuthRequester = <T>(path: string, options?: Parameters<AuthRequester>[1]) =>
  apiClient<ClientApiResponse<T>>(path, options as RequestOptions);

export const faceVerifyApi = createFaceVerifyContract(request);
export type { FaceVerifyResult, FaceVerifyStartParams, FaceVerifyStartResult } from './face-verify.types';
