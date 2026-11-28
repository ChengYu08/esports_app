import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";
import { apiClient } from "@/core/network/api-client";
import { fetchTransferTasks, issueClubTransferAccess, respondToTransferTask } from "./order-transfer.api";
import type { TransferTask } from "./order-transfer.api";
import { mapTransferTaskCard, transferApplicationRows } from "./order-transfer";
import { buildOrderTopTabs } from "./order-top-tabs";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
const require = createRequire(import.meta.url);
require.extensions[".svg"] = (module) => { module.exports = 1; };
require.extensions[".webp"] = (module) => { module.exports = 1; };
const { mapOrder, acceptOrder } = await import("./order.api");

const baseOrder = { id: "42", orderType: "COMPANION", orderStatus: "ACCEPTED", receiverUserId: "7" };

describe("陪玩订单转单操作", () => {
  it("只让符合条件的当前主陪发起转单，兼容没有转单信息的旧订单", () => {
    expect(mapOrder(baseOrder, 0, "accept", "7").actions.map((action) => action.key)).toEqual(["transferApply", "start"]);
    expect(mapOrder(baseOrder, 0, "accept", "8").actions.map((action) => action.key)).not.toContain("transferApply");
    expect(mapOrder({ ...baseOrder, orderType: "EXAM" }, 0, "accept", "7").actions.map((action) => action.key)).toEqual(["start"]);
  });

  it.each(["ACCEPTED", "IN_SERVICE"])("活动订单 %s 时与普通订单一样允许当前主陪申请转单", (orderStatus) => {
    const activity = { ...baseOrder, orderType: "ACTIVITY", orderStatus };
    expect(mapOrder(activity, 0, "accept", "7").actions.map((action) => action.key)).toContain("transferApply");
    expect(mapOrder(activity, 0, "accept", "8").actions.map((action) => action.key)).not.toContain("transferApply");
    expect(mapOrder({ ...activity, isSettle: true }, 0, "accept", "7").actions.map((action) => action.key)).not.toContain("transferApply");
  });

  it.each(["PENDING", "IN_PROGRESS", "TIMED_OUT"])("%s 阻止履约，包括仍在服务中的订单", (status) => {
    const order = mapOrder({ ...baseOrder, orderStatus: "IN_SERVICE", orderTransferInfo: { status, viewerIsCurrentReceiver: true } }, 0, "accept", "7");
    expect(order.actions).toEqual([]);
  });

  it("撤销恢复操作，转出只读，当前承接陪玩转入后可再次申请", () => {
    const revoked = mapOrder({ ...baseOrder, orderTransferInfo: { status: "REVOKED", viewerIsCurrentReceiver: true } }, 0, "accept", "7");
    expect(revoked.actions.map((action) => action.key)).toEqual(["transferApply", "start"]);

    const outgoing = mapOrder({ ...baseOrder, orderTransferInfo: { status: "SUCCEEDED", viewerTransferredOut: true } }, 0, "accept", "8");
    expect(outgoing.statusLabel).toBe("已转出");
    expect(outgoing.actions).toEqual([]);

    const incoming = mapOrder({
      ...baseOrder, multiCompanion: true, multiCompanionCount: 2,
      orderTransferInfo: { status: "SUCCEEDED", transferInOrder: true, viewerIsCurrentReceiver: true },
    }, 0, "accept", "7");
    expect(incoming.actions.map((action) => action.key)).toEqual(["transferApply", "start"]);

    const inService = mapOrder({
      ...baseOrder, orderStatus: "IN_SERVICE", orderTransferInfo: incoming.orderTransferInfo,
    }, 0, "accept", "7");
    expect(inService.actions.map((action) => action.key)).toContain("transferApply");
  });

  it("老板侧只读取转单提示，并优先展示当前服务人员", () => {
    const buyerOrder = mapOrder({
      ...baseOrder, statusDesc: "正在匹配新的服务人员", receiverNickname: "当前陪玩", sellerName: "原陪玩",
      orderTransferInfo: { status: "PENDING", reasonDescription: "内部说明" },
    }, 0, "place", "18");
    expect(buyerOrder.buyerTransferHint).toBe("正在匹配新的服务人员");
    expect(buyerOrder.orderTransferInfo).toBeUndefined();
    expect(buyerOrder.sellerName).toBe("当前陪玩");
  });
});

describe("派单中心转单接口", () => {
  it("按 PC 契约传订单号和订单 ID 并保留访问码", async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({ code: "SUCCESS", data: { code: "one-time-code", orderId: "9100430" } });
    await expect(issueClubTransferAccess({ orderId: "9100430", orderNo: "DJ123" }, "token")).resolves.toEqual({ code: "one-time-code", orderId: "9100430" });
    expect(apiClient).toHaveBeenLastCalledWith("/client/v1/orderTransfer/clubAccessCode?orderId=9100430&orderNo=DJ123", expect.objectContaining({ token: "token" }));
  });
  const pendingTask = {
    transferId: "2140000000000000123", roundId: "2140000000000000124", orderId: "42", taskStatus: "PENDING",
  } satisfies TransferTask;

  it("派单中心只有一个转单筛选，保留普通抢单入口", () => {
    const dispatch = buildOrderTopTabs(true, false).find((tab) => tab.key === "dispatch");
    expect(dispatch?.filters.map((filter) => filter.label)).toEqual(["抢单中", "抢单记录", "转单"]);
  });

  it("按现有订单卡片口径映射派单字段，仅有效待接任务可操作", () => {
    const card = mapTransferTaskCard({
      ...pendingTask, orderNo: "DJ42", orderTitle: "排位-双排", buyerNickname: "老板甲", gameName: "王者荣耀",
      price: 30, quantity: 2, totalPrice: 60, publishTime: "2026-11-24T18:10:00", roundType: "DESIGNATED",
      remark: "先沟通", canReject: false,
    }, false);
    expect(card).toMatchObject({
      orderNo: "DJ42", sourceLabel: "客服派单", sellerName: "老板甲", serviceName: "排位-双排",
      gameName: "王者荣耀", createTime: "2026-11-24T18:10:00", unitPrice: "30", totalPrice: "60", quantity: 2,
      statusLabel: "待接单", remark: "先沟通",
    });
    expect(card.actions.map(({ key }) => key)).toEqual(["transferAccept"]);
    expect(mapTransferTaskCard(pendingTask, false).actions.map(({ key }) => key)).toEqual(["transferReject", "transferAccept"]);
    expect(mapTransferTaskCard(pendingTask, true)).toMatchObject({ sourceLabel: "转让单", statusLabel: "已超时", actions: [] });
    expect(mapTransferTaskCard({ ...pendingTask, taskStatus: "ACCEPTED" }, true)).toMatchObject({ statusLabel: "已接单", actions: [] });
    expect(mapTransferTaskCard({ ...pendingTask, taskStatus: "REJECTED" }, false)).toMatchObject({ statusLabel: "已拒绝", actions: [] });
  });

  it("申请信息只展示服务端返回的本人申请", () => {
    expect(transferApplicationRows({ status: "SUCCEEDED" })).toEqual([]);
    expect(transferApplicationRows({ status: "REVOKED", applicationTime: "2026-11-24T18:10:00", reasonCode: "TIME_CONFLICT", revokeReason: "已协调" })).toEqual([
      { label: "申请时间", value: "2026-11-24 18:10:00" },
      { label: "售后客服", value: "-" },
      { label: "转单原因", value: "时间冲突" },
      { label: "撤销原因", value: "已协调" },
    ]);
  });

  it("允许新主陪使用完整的订单 ID 重新组队", async () => {
    const orderId = "2140000000000000123";
    vi.mocked(apiClient).mockResolvedValueOnce({ code: "SUCCESS" });
    await acceptOrder(orderId, "token", [7]);
    expect(apiClient).toHaveBeenLastCalledWith("/client/v1/order/accept", expect.objectContaining({
      body: { action: { orderId, companionUserIds: [7] } },
    }));
  });

  it("分页查询保留大整数标识，接单传回原始转单与轮次", async () => {
    const task = pendingTask;
    const records = [task, { ...task, taskStatus: "REJECTED" }];
    vi.mocked(apiClient).mockResolvedValueOnce({ code: "SUCCESS", data: { records, total: 45 } });
    const page = await fetchTransferTasks(2, "token");
    expect(apiClient).toHaveBeenLastCalledWith("/client/v1/orderTransfer/taskPageList", expect.objectContaining({
      body: { page: 2, pageSize: 20, action: { taskType: "ALL" } },
    }));
    expect(page.items).toEqual(records);
    expect(page.hasMore).toBe(true);
    vi.mocked(apiClient).mockResolvedValueOnce({ code: "DEMAND_ENDED", info: "该需求已结束" });
    await expect(respondToTransferTask("accept", page.items[0], "token")).rejects.toThrow("该需求已结束");
    expect(apiClient).toHaveBeenLastCalledWith("/client/v1/orderTransfer/accept", expect.objectContaining({
      body: { action: { transferId: task.transferId, roundId: task.roundId } },
    }));
  });
});

it("转单接单名单与任务轮次一次提交，拒单不携带名单", async () => {
  vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS" });
  const task: TransferTask = { transferId: "2140000000000000123", roundId: "2140000000000000124", orderId: "42", taskStatus: "PENDING" };
  await respondToTransferTask("accept", task, "token", [7, 8]);
  expect(apiClient).toHaveBeenLastCalledWith("/client/v1/orderTransfer/accept", {
    method: "POST", token: "token", body: { action: { transferId: task.transferId, roundId: task.roundId, companionUserIds: [7, 8] } },
  });
  await respondToTransferTask("reject", task, "token", [7, 8]);
  expect(apiClient).toHaveBeenLastCalledWith("/client/v1/orderTransfer/reject", {
    method: "POST", token: "token", body: { action: { transferId: task.transferId, roundId: task.roundId } },
  });
});
