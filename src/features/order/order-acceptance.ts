import { useAuthStore } from "@esports/auth";
import { create } from "zustand";

import { searchUsers } from "@/features/search/api/search.api";
import { parseServerDateTime } from "@/shared/time/server-date";
import { multiCompanionNeedSelect, requiresMultiCompanionTeam } from "./multi-companion";
import { respondToTransferTask, type TransferTask } from "./order-transfer.api";
import { acceptOrder, fetchMultiCompanionCandidates, type MultiCompanionCandidate } from "./order.api";
import type { OrderItemModel } from "./order.types";

type AcceptanceOrder = Pick<OrderItemModel, "id" | "multiCompanion"> & { multiCompanionCount?: number | null };
type CandidatePage = { items: MultiCompanionCandidate[]; hasMore: boolean; nextPage: number };

export type OrderAcceptanceSelection = {
  id: number;
  orderId: string;
  userId: string | undefined;
  token: string;
  needSelect: number;
  loadCandidates?: () => Promise<MultiCompanionCandidate[]>;
  searchCandidates?: (keyword: string, page: number, signal?: AbortSignal) => Promise<CandidatePage>;
  accept: (userIds: number[]) => Promise<void>;
  finish: (accepted: boolean) => void;
};

export const useOrderAcceptance = create<{ selection: OrderAcceptanceSelection | null }>(() => ({
  selection: null,
}));

let nextSelectionId = 0;
const pendingOrders = new Set<string>();

type AcceptanceOptions = Pick<OrderAcceptanceSelection, "loadCandidates" | "searchCandidates"> & {
  submit: (userIds?: number[]) => Promise<void>;
  validate?: () => void;
};

/** 普通接单、转单和客服派单共用取消、防重及登录校验。名单随接单请求一次提交。 */
async function acceptWithTeam(order: AcceptanceOrder, token: string, options: AcceptanceOptions): Promise<boolean> {
  const userId = useAuthStore.getState().user?.id;
  const validate = () => {
    const auth = useAuthStore.getState();
    if (auth.accessToken !== token || auth.user?.id !== userId) {
      throw new Error("登录状态已变化，请重新操作");
    }
    options.validate?.();
  };
  validate();
  const pendingKey = `${userId}:${order.id}`;
  if (pendingOrders.has(pendingKey) || useOrderAcceptance.getState().selection) {
    return false;
  }
  pendingOrders.add(pendingKey);
  try {
    if (!requiresMultiCompanionTeam(order)) {
      await options.submit();
      return true;
    }
    const needSelect = multiCompanionNeedSelect(order);
    return await new Promise<boolean>((resolve) => {
      let submitting = false;
      let accepted = false;
      const selection: OrderAcceptanceSelection = {
        id: ++nextSelectionId,
        orderId: order.id,
        userId,
        token,
        needSelect,
        loadCandidates: options.loadCandidates,
        searchCandidates: options.searchCandidates,
        accept: async (userIds) => {
          validate();
          if (useOrderAcceptance.getState().selection !== selection) {
            throw new Error("选人已取消，请重新操作");
          }
          if (submitting || accepted) {
            throw new Error("接单处理中，请勿重复提交");
          }
          if (userIds.length !== needSelect || new Set(userIds).size !== needSelect
            || userIds.some((id) => !Number.isSafeInteger(id) || id <= 0 || String(id) === userId)) {
            throw new Error(`请选择 ${needSelect} 名不同的陪玩一同服务，不能选择自己`);
          }
          submitting = true;
          try {
            await options.submit([...userIds]);
            accepted = true;
          } finally {
            submitting = false;
          }
        },
        finish: (confirmed) => {
          if (useOrderAcceptance.getState().selection === selection) {
            useOrderAcceptance.setState({ selection: null });
          }
          resolve(confirmed && accepted);
        },
      };
      useOrderAcceptance.setState({ selection });
    });
  } finally {
    pendingOrders.delete(pendingKey);
  }
}

/** 指定主陪的普通订单可直接读取订单候选名单。 */
export function acceptOrderWithTeam(order: AcceptanceOrder, token: string): Promise<boolean> {
  return acceptWithTeam(order, token, {
    loadCandidates: () => fetchMultiCompanionCandidates(order.id, token),
    submit: (ids) => ids === undefined ? acceptOrder(order.id, token) : acceptOrder(order.id, token, ids),
  });
}

/** 转入前没有完整订单访问权，使用任务提供的俱乐部搜索同行。 */
export function acceptTransferTaskWithTeam(task: TransferTask, token: string): Promise<boolean> {
  return acceptWithTeam({ ...task, id: task.orderId }, token, {
    validate: () => {
      if (task.taskStatus !== "PENDING" || Date.now() >= parseServerDateTime(task.expireTime)) {
        throw new Error("该转单任务已结束，请刷新后重试");
      }
      if (!task.transferId || !task.roundId) {
        throw new Error("转单任务信息缺失，请刷新后重试");
      }
      if (task.multiCompanion && (!task.companionClubId || String(task.companionClubId) === "0")) {
        throw new Error("订单俱乐部信息缺失，请刷新后重试");
      }
    },
    searchCandidates: (keyword, page, signal) => searchUsers(keyword, page, 20, signal, task.companionClubId ?? undefined),
    submit: (ids) => ids === undefined
      ? respondToTransferTask("accept", task, token)
      : respondToTransferTask("accept", task, token, ids),
  });
}
