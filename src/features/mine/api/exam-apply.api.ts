import { apiClient } from "@/core/network/api-client";

type Response<T> = { code: string; info?: string; data?: T };
export type ExamGame = { gameId?: number | null; gameName?: string; gameIconUrl?: string; remainCount?: number | null; recruitCount?: number | null };
export type ExamClub = { clubId?: number | null; clubName?: string; logoUrl?: string; memberCount?: number | null; gameList?: ExamGame[] };
export type ExamDetail = { recruitId?: number | null; examNotice?: string; canApply?: boolean | null; canApplyReason?: string };
async function post<T>(path: string, token: string, body: unknown): Promise<T> {
  const result = await apiClient<Response<T>>(path, { method: "POST", token, body });
  if (result.code !== "SUCCESS" || result.data == null) {
    throw new Error(result.info || "加载失败，请重试");
  }
  return result.data;
}
export const fetchExamOptions = (token: string) => post<ExamClub[]>("/client/v1/examApply/options", token, {});
export const fetchExamDetail = (token: string, clubId: number, gameId: number) => post<ExamDetail>("/client/v1/examApply/detail", token, { action: { clubId, gameId } });

export type ExamLevel = { levelId?: number | null; levelName?: string; price?: number | string; personCount?: number | null };
export type ExamMode = { modeId?: number | null; modeName?: string; levelList?: ExamLevel[] };
export type Examiner = { userId?: number | null; nickname?: string; headImage?: string; online?: number | null };
export type ExamConfig = { modeList?: ExamMode[]; examinerList?: Examiner[] };
export type ExamOrderAction = { recruitId: number; clubId: number; gameId: number; examModeId: number; examLevelId: number; examinerUserId: number; examPersonCount: number };
export const fetchExamConfig = (token: string, clubId: number, gameId: number) => post<ExamConfig>("/client/v1/examApply/config", token, { action: { clubId, gameId } });
export const createExamOrder = (token: string, action: ExamOrderAction) => post<{ orderId?: number | null; totalPrice?: number | string }>("/client/v1/examOrder/create", token, { action });
