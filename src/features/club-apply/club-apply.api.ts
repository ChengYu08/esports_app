import { apiClient } from "@/core/network/api-client";
export type ClubApplyAuditStatus = 1 | 2 | 3 | 4;
export interface ClubApplySubmitAction {
  mainBodyName: string
  legalIdCardFrontUrl: string
  legalIdCardBackUrl: string
  legalPhone: string
  entryRegisterFileUrl: string
  businessLicenseUrl: string
  authorizationLetterUrl: string
  servicePriceListUrl: string
  afterSaleServiceUrl: string
  clubName: string
  actualManagerName: string
  actualManagerWechat: string
  actualManagerPhone: string
  managerIdCardFrontUrl: string
  managerIdCardBackUrl: string
  /** 选填，空值时整体不传（后端按 0 落库） */
  monthlyTurnover?: number | null
  companionCount?: number
  idempotencyKey: string
}

/** 提交返回：applyId 为字符串（后端 ToStringSerializer） */
export interface ClubApplySubmitVO {
  applyId?: string
  auditStatus?: ClubApplyAuditStatus | number
  auditStatusDesc?: string
}

/** 商务对接二维码：qrCodeUrl 未配置时为 null，仅展示 tip */
export interface ClubApplyContactQrCodeVO {
  qrCodeUrl?: string | null
  tip?: string
}

/** 模版下载地址：未配置时为 null，对应下载入口隐藏 */
export interface ClubApplyTemplateVO {
  entryRegisterTemplateUrl?: string | null
  authorizationTemplateUrl?: string | null
}

/** 入驻申请详情（C 端 detail / 后台 getDetail 同一 VO） */
export interface ClubApplyVO {
  version?: number
  issueFields?: string

  id?: string
  applicantUserId?: string
  ownerUserId?: string
  previousApplyId?: string
  clubId?: string
  clubName?: string
  mainBodyName?: string
  legalPhone?: string
  actualManagerName?: string
  actualManagerPhone?: string
  actualManagerWechat?: string
  monthlyTurnover?: number | string | null
  companionCount?: number | null
  entryRegisterFileUrl?: string
  businessLicenseUrl?: string
  legalIdCardFrontUrl?: string
  legalIdCardBackUrl?: string
  authorizationLetterUrl?: string
  managerIdCardFrontUrl?: string
  managerIdCardBackUrl?: string
  servicePriceListUrl?: string
  afterSaleServiceUrl?: string
  auditStatus?: ClubApplyAuditStatus | number
  auditStatusDesc?: string
  auditBy?: string
  auditByName?: string
  auditTime?: string
  auditRemark?: string
  createTime?: string
  updateTime?: string
}


export async function clubApplyRequest<T>(token: string, endpoint: string, body?: unknown): Promise<T> {
  const result = await apiClient<{ code: string; info?: string; data: T }>(`/client/v1/clubApply/${endpoint}`, {
    token, method: body === undefined ? "GET" : "POST", body,
  });
  if (result.code !== "SUCCESS") {
    throw new Error(result.info || "请求失败，请稍后重试");
  }
  return result.data;
}
