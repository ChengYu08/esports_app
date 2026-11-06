import type { AliFaceVerifyResult } from '../../../modules/ali-face-verify';
import type { FaceVerifyResult } from './face-verify.types';

export type FaceVerifyPhase =
  | 'starting' // install/getMetaInfo/start 进行中
  | 'verifying' // SDK 刷脸进行中（原生页在前台）
  | 'checking' // 服务端结果确认中
  | 'success'
  | 'pending' // 服务端返回 INIT：不轮询，等用户手动查询
  | 'failure';

/** SDK 侧失败的展示文案：reason 有值直出，否则按响应码给出中文说明 */
export function sdkFailureMessage(result: AliFaceVerifyResult): string {
  if (result.reason) return result.reason;
  switch (result.code) {
    case 1003:
      return '已取消人脸认证';
    case 1004:
      return '人脸认证超时，请重新认证';
    case 2002:
      return '网络连接失败，请检查网络后重试';
    case 2003:
      return '设备时间异常，请校准系统时间后重试';
    default:
      return '人脸认证未通过，请重新认证';
  }
}

/** 服务端 result 失败态的展示文案：FAILED 直出服务端 message（对齐 PC），EXPIRED 提示过期 */
export function faceResultFailureMessage(result: FaceVerifyResult): string {
  if (result.status === 'FAILED') {
    return result.message && result.message !== 'success'
      ? result.message
      : '人脸认证未通过，请重新认证';
  }
  return '人脸认证已过期，请重新认证';
}

export function faceVerifyErrorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : '人脸认证失败，请稍后重试';
}

/**
 * 集成文档 §1：start 返回「未进行实名认证 / 未完成三要素认证」说明缺二要素，
 * 客户端动作是打开姓名+身份证认证；文案必须完全匹配，不能包含匹配。
 */
export function shouldGuideRealName(message: string): boolean {
  return message === '未进行实名认证' || message === '未完成三要素认证';
}
