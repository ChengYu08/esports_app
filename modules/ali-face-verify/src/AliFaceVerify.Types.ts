/**
 * SDK 原始响应码（com.dtf.face.api.IDTResponseCode）：
 * 1000 流程完成 / 1001 系统错误 / 1003 用户取消 / 1004 用户超时 / 2002 网络错误 / 2003 设备时间错误 / 2006 验证失败。
 * -1 表示未进入 SDK 的前置校验失败，具体原因见 failCode。
 */
export type AliFaceVerifyResultCode = 1000 | 1001 | 1003 | 1004 | 2002 | 2003 | 2006 | -1;

/** 前置校验失败码（code === -1 时存在） */
export type AliFaceVerifyFailureCode = 'INVALID_PARAM' | 'BUSY' | 'NO_ACTIVITY' | 'ERROR';

export type AliFaceVerifyResult = {
  code: AliFaceVerifyResultCode;
  /**
   * 仅 code === 1000 时为 true，且只代表客户端刷脸流程走完，
   * 最终认证结果必须以服务端 face/enroll/result 查询为准。
   */
  success: boolean;
  failCode?: AliFaceVerifyFailureCode;
  reason: string;
  videoFilePath?: string | null;
};

export type AliFaceVerifyOptions = {
  /** 是否返回活体视频（extParams: use_video） */
  useVideo?: boolean;
  /** 刷脸页语言，如 'zh'（extParams: language） */
  language?: string;
  /** 人脸圈大小 */
  faceCircleSize?: 'S' | 'M' | 'L';
  /** 刷脸页方向，默认竖屏 */
  screenOrientation?: 'portrait' | 'landscape';
};

/**
 * 约定（勿删）：
 * 1. certifyId 一次性 —— 任何失败/取消/过期后的重试都必须重新调用 face/enroll/start 获取新 certifyId，不得复用。
 * 2. SDK 回调 success 仅代表流程完成，最终结果以服务端 face/enroll/result 为准。
 */
