import { apiClient } from "@/core/network/api-client";

type ApiEnvelope<T> = { code?: string; info?: string; data?: T };

/** 会员业务错误：携带服务端业务码（如 MEMBER_NOT_INITIALIZED），供页面判断重登引导 */
export class MemberApiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

/**
 * 会员等级目录项，字段与 PC 端 useMemberPage 的 MemberGrade 保持一致。
 * 服务端 Jackson 配置了 non_null 序列化：值为 null 的字段会整个从 JSON 中省略，
 * 因此可空字段在运行时可能是 undefined，一律按可选处理。
 */
export interface MemberGrade {
  id: string | number;
  gradeCode: string;
  gradeName: string;
  minWealth: string;
  /** 满级（黑钻）无上限，字段会被省略 */
  maxWealth?: string | null;
  cardImageUrl?: string | null;
  description?: string | null;
}

/** GET /client/v1/member/getMemberInfo 返回的会员档案 */
export interface MemberInfo {
  currentGrade: MemberGrade;
  totalWealth: string;
  grades: MemberGrade[];
}

/** GET /client/v1/member/benefits 返回的权益分组：两组互斥，合集覆盖全部有效权益 */
export interface MemberBenefits {
  gradeBenefits: MemberBenefit[];
  otherBenefits: MemberBenefit[];
}

/** 正式会员权益展示项，字段对齐服务端 ClientMemberBenefitVO */
export interface MemberBenefit {
  id: string | number;
  benefitName: string;
  /** 目标等级内容组的副描述，仅 gradeBenefits 中已配置的权益返回 */
  subDescription?: string | null;
  benefitType: string;
  /** 权益图标地址，支持 PNG/JPG/WebP/SVG */
  iconUrl?: string | null;
  /** PC 端类型里有该字段，但服务端 C 端 VO 当前不下发，保留仅为对齐 PC 类型 */
  grayIconUrl?: string | null;
  /** 权益说明图 */
  introImageUrl?: string | null;
  /** APP 权益说明图（存量未配置时为空），移动端详情优先使用 */
  appIntroImageUrl?: string | null;
  comingSoon?: boolean;
}

/** GET /client/v1/member/gradeProgress 返回的目标等级进度 */
export interface MemberProgress {
  targetGrade: MemberGrade;
  totalWealth: string;
  requiredWealth: string;
  remainingWealth: string;
  reached: boolean;
}

function requireSuccess<T>(response: ApiEnvelope<T>, fallback: string): T {
  if (response.code !== "SUCCESS" || response.data === undefined) {
    throw new MemberApiError(response.info || fallback, response.code);
  }
  return response.data;
}

export type MemberPrivilegeCode = "NICKNAME_COLOR" | "WEALTH_INVISIBLE";
export type MemberPrivilege = { privilegeCode: string; enabled: boolean };

export type MemberServiceDetail = { exclusiveServiceMethod: string; qrImageUrl?: string | null };
export type MemberPrivilegeSettings = { privileges: MemberPrivilege[]; serviceDetails: MemberServiceDetail[] };

export async function fetchMemberPrivilegeSettings(token: string, signal?: AbortSignal): Promise<MemberPrivilegeSettings> {
  const response = await apiClient<ApiEnvelope<MemberPrivilegeSettings>>("/client/v1/member/getPrivileges", { token, signal });
  const data = requireSuccess(response, "权益设置加载失败");
  if (!data || !Array.isArray(data.privileges) || data.privileges.some((item) => typeof item.privilegeCode !== "string" || typeof item.enabled !== "boolean")) {
    throw new Error("权益设置数据不完整");
  }
  return { privileges: data.privileges, serviceDetails: Array.isArray(data.serviceDetails) ? data.serviceDetails : [] };
}

export async function fetchMemberPrivileges(token: string, signal?: AbortSignal): Promise<MemberPrivilege[]> {
  return (await fetchMemberPrivilegeSettings(token, signal)).privileges;
}

export async function saveMemberPrivilege(token: string, privilegeCode: MemberPrivilegeCode, enabled: boolean): Promise<MemberPrivilege> {
  const response = await apiClient<ApiEnvelope<MemberPrivilege>>("/client/v1/member/setPrivilege", {
    method: "POST", token, body: { privilegeCode, enabled },
  });
  const item = requireSuccess(response, "权益设置保存失败");
  if (!item || item.privilegeCode !== privilegeCode || typeof item.enabled !== "boolean") {
    throw new Error("权益设置保存结果不完整");
  }
  return item;
}

/**
 * 会员档案：当前等级 + 总财富 + 全量等级目录。
 * 校验口径与文案同 PC 端 useMemberPage.loadInfo：档案结构完整、当前等级必须在目录中、
 * 目录至少两个等级（第一级白银仅作基准，不展示）。
 */
export async function fetchMemberInfo(token?: string, signal?: AbortSignal): Promise<MemberInfo> {
  const response = await apiClient<ApiEnvelope<MemberInfo>>("/client/v1/member/getMemberInfo", {
    token,
    signal,
  });
  const data = requireSuccess(response, "会员信息加载失败");
  const currentId = String(data.currentGrade?.id ?? "");
  if (!data.currentGrade || !Array.isArray(data.grades) || !data.grades.length) {
    throw new Error("会员等级信息不完整");
  }
  const gradeIds = data.grades.map((grade) => String(grade.id));
  if (!gradeIds.includes(currentId)) {
    throw new Error("当前会员等级不在等级目录中");
  }
  if (gradeIds.length < 2) {
    throw new Error("暂无可展示的会员等级");
  }
  return data;
}

/** 指定等级的权益列表：gradeBenefits 为该等级拥有，otherBenefits 为其余待解锁权益 */
export async function fetchGradeBenefits(
  gradeId: string,
  token?: string,
  signal?: AbortSignal,
): Promise<MemberBenefits> {
  const response = await apiClient<ApiEnvelope<MemberBenefits>>(
    `/client/v1/member/benefits?gradeId=${encodeURIComponent(gradeId)}`,
    { token, signal },
  );
  const data = requireSuccess(response, "会员权益加载失败");
  // 服务端 non_null 序列化下空列表可能被省略，兜底为空数组避免上层取 length 报错
  return {
    gradeBenefits: data.gradeBenefits ?? [],
    otherBenefits: data.otherBenefits ?? [],
  };
}

/** 目标等级进度（口径同 PC 端：仅当目标等级高于当前等级时调用） */
export async function fetchGradeProgress(
  gradeId: string,
  token?: string,
  signal?: AbortSignal,
): Promise<MemberProgress> {
  const response = await apiClient<ApiEnvelope<MemberProgress>>(
    `/client/v1/member/gradeProgress?gradeId=${encodeURIComponent(gradeId)}`,
    { token, signal },
  );
  return requireSuccess(response, "会员进度加载失败");
}
