import { formatOrderTime } from "./order-detail-format";
import type { TransferTask } from "./order-transfer.api";
import type { OrderAction, OrderItemModel } from "./order.types";

export const TRANSFER_REASONS = [
  { value: "TEMPORARY_UNAVAILABLE", label: "临时有事，无法按时履约" },
  { value: "TIME_CONFLICT", label: "时间冲突" },
  { value: "DEVICE_OR_NETWORK", label: "设备或网络问题" },
  { value: "OTHER", label: "其他" },
] as const;

export type TransferReason = (typeof TRANSFER_REASONS)[number]["value"];
export const MAX_TRANSFER_DESCRIPTION = 200;

export const TRANSFER_STATUS_LABELS = {
  PENDING: "待处理",
  IN_PROGRESS: "转单中",
  TIMED_OUT: "转单超时",
  SUCCEEDED: "转单成功",
  REVOKED: "已撤销",
} as const;

export type OrderTransferInfo = {
  status: keyof typeof TRANSFER_STATUS_LABELS;
  viewerIsCurrentReceiver?: boolean;
  viewerTransferredOut?: boolean;
  transferInOrder?: boolean;
  applicationTime?: string;
  reasonCode?: TransferReason;
  reasonDescription?: string;
  customerServiceNickname?: string;
  revokeReason?: string;
  companions?: { userId: string; nickname?: string; headImage?: string; current?: boolean; transferredOut?: boolean }[];
};

const TASK_STATUS_LABELS = { PENDING: "待接单", ACCEPTED: "已接单", REJECTED: "已拒绝", EXPIRED: "已超时" } as const;
const TRANSFER_TASK_ACCEPT: OrderAction = { key: "transferAccept", label: "立即接单", variant: "primary" };
const TRANSFER_TASK_REJECT: OrderAction = { key: "transferReject", label: "拒绝", variant: "secondary" };

export function transferTaskKey(task: TransferTask) {
  // 同一轮重邀后可能同时保留拒绝记录和新的响应。
  return `${task.transferId}:${task.roundId}:${task.taskStatus}`;
}

export function mapTransferTaskCard(task: TransferTask, expired: boolean): OrderItemModel {
  const status = task.taskStatus === "PENDING" && expired ? "EXPIRED" : task.taskStatus;
  const actions = status === "PENDING"
    ? task.canReject !== false ? [TRANSFER_TASK_REJECT, TRANSFER_TASK_ACCEPT] : [TRANSFER_TASK_ACCEPT]
    : [];
  return {
    id: transferTaskKey(task),
    orderNo: task.orderNo || task.orderId,
    status: "waitingService",
    statusLabel: TASK_STATUS_LABELS[status],
    dispatchTransferStatus: status,
    sourceLabel: task.roundType === "DESIGNATED" ? "客服派单" : "转让单",
    sellerName: task.buyerNickname || "老板",
    sellerAvatar: require("../../../assets/images/avatar_default.webp"),
    serviceName: task.orderTitle || task.gameName || "陪玩服务",
    gameName: task.gameName || "-",
    createTime: task.publishTime,
    unitPrice: String(task.price ?? "-"),
    quantity: task.quantity ?? 0,
    billingUnitName: task.billingUnitName ?? "小时",
    totalPrice: String(task.totalPrice ?? "-"),
    remark: task.remark,
    actions,
  };
}

export function transferApplicationRows(info: OrderTransferInfo) {
  if (!info.applicationTime) {
    return [];
  }
  const reason = TRANSFER_REASONS.find(({ value }) => value === info.reasonCode)?.label ?? info.reasonCode;
  return [
    { label: "申请时间", value: formatOrderTime(info.applicationTime) },
    { label: "售后客服", value: info.customerServiceNickname || "-" },
    { label: "转单原因", value: reason || "-" },
    ...(info.reasonDescription ? [{ label: "情况说明", value: info.reasonDescription }] : []),
    ...(info.revokeReason ? [{ label: "撤销原因", value: info.revokeReason }] : []),
  ];
}

export function buyerTransferHint(value?: string) {
  if (value === "正在匹配新的服务人员" || value === "客服正在继续为您处理，请稍候") {
    return value;
  }
  return undefined;
}

export function transferBlocksFulfillment(info?: OrderTransferInfo) {
  return info?.viewerTransferredOut === true || info?.status === "PENDING"
    || info?.status === "IN_PROGRESS" || info?.status === "TIMED_OUT";
}

export function companionTransferActions(
  actions: readonly OrderAction[],
  order: Pick<OrderItemModel, "orderType" | "status" | "receiverUserId" | "orderTransferInfo">,
  viewerId?: string,
  settled?: boolean,
): readonly OrderAction[] {
  const { orderTransferInfo: info, orderType, status, receiverUserId } = order;
  if (transferBlocksFulfillment(info)) {
    return [];
  }
  const isCurrentReceiver = info?.viewerIsCurrentReceiver ?? Boolean(viewerId && viewerId === receiverUserId);
  if (!isCurrentReceiver || orderType !== "COMPANION" || settled
    || (status !== "waitingService" && status !== "inService")) {
    return actions;
  }
  return [{ key: "transferApply", label: "转单申请", variant: "secondary" }, ...actions];
}

export function canReselectTransferTeam(order?: OrderItemModel) {
  return Boolean(order?.orderTransferInfo?.transferInOrder && order.orderTransferInfo.viewerIsCurrentReceiver
    && !transferBlocksFulfillment(order.orderTransferInfo)
    && order.multiCompanion && (order.multiCompanionCount ?? 1) > 1
    && (order.status === "waitingService" || order.status === "inService"));
}
