import { apiClient } from "@/core/network/api-client";
import type { OrderReview, OrderReviewInput } from "./order.api";
import { buildExamOrderQuery, type ExamOrderFilter, type ExamRole } from "./exam-order-query";

type Envelope<T> = { code: string; info?: string; data?: T };
export type ExamOrder = {
  id: number; orderNo?: string; orderStatus?: string; examResult?: string; examRemark?: string;
  examReviewed?: boolean; examReviewExists?: boolean; buyerUserId?: number; buyerNickname?: string;
  buyerHeadImage?: string; receiverUserId?: number; receiverNickname?: string; receiverHeadImage?: string;
  companionClubName?: string; clubName?: string; gameId?: number | string; gameName?: string; gameIconUrl?: string;
  examModeName?: string; examLevelName?: string; examPersonCount?: number; totalPrice?: number | string;
  createTime?: string; payDeadline?: string; paidTime?: string; examResultTime?: string;
};
export async function fetchExamOrderPage(token: string, role: ExamRole, filter: ExamOrderFilter, page: number, signal?: AbortSignal) {
  const response = await apiClient<Envelope<{ records?: ExamOrder[]; list?: ExamOrder[]; total?: number }>>("/client/v1/order/getPageList", { method: "POST", token, body: buildExamOrderQuery(role, filter, page), signal });
  if (response.code !== "SUCCESS" || !response.data) {
    throw new Error(response.info || "考核订单加载失败");
  }
  const records = response.data.records ?? response.data.list ?? [];
  const total = Number(response.data.total) || records.length;
  return { records, hasMore: records.length === 20 && page * 20 < total };
}

export async function examOrderAction(token: string, path: string, action: Record<string, unknown>) {
  const response = await apiClient<Envelope<unknown>>(path, { method: "POST", token, body: { action } });
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "操作失败，请重试");
  }
}

export async function fetchExamOrderDetail(token: string, orderId: string, signal?: AbortSignal): Promise<ExamOrder> {
  const response = await apiClient<Envelope<ExamOrder & { orderInfo?: ExamOrder; examReviewed?: boolean }>>(`/client/v1/order/getDetail?orderId=${encodeURIComponent(orderId)}`, { method: "GET", token, signal });
  if (response.code !== "SUCCESS" || !response.data) {
    throw new Error(response.info || "订单详情加载失败");
  }
  return { ...response.data, ...response.data.orderInfo };
}

/** 查询考核评价：未评价时后端返回 data 空，映射为 null（对齐 ExamReviewController.get） */
export async function fetchExamReview(token: string, orderId: string | number): Promise<OrderReview | null> {
  const response = await apiClient<Envelope<{ rating?: number; content?: string; imageUrls?: string[]; isAnonymous?: boolean } | null>>("/client/v1/examReview/get", { method: "POST", token, body: { action: { orderId } } });
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "考核评价加载失败");
  }
  const data = response.data;
  if (!data) {
    return null;
  }
  return { rating: Number(data.rating) || 0, content: data.content ?? "", imageUrls: data.imageUrls ?? [], anonymous: Boolean(data.isAnonymous) };
}

/** 提交考核评价：评分必填，内容/图片/匿名对齐 ExamReviewSubmitAction（tags 第一版不传） */
export async function submitExamReview(token: string, orderId: string | number, input: OrderReviewInput): Promise<void> {
  const response = await apiClient<Envelope<unknown>>("/client/v1/examReview/submit", {
    method: "POST",
    token,
    body: { action: { orderId, rating: input.rating, content: input.content, imageUrls: input.imageUrls, isAnonymous: input.anonymous } },
  });
  if (response.code !== "SUCCESS") {
    throw new Error(response.info || "评价提交失败");
  }
}
