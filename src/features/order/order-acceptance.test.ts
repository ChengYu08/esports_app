import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acceptOrderWithTeam, acceptTransferTaskWithTeam, useOrderAcceptance } from "./order-acceptance";
import type { TransferTask } from "./order-transfer.api";

const { auth, acceptOrder, candidates, transfer, search } = vi.hoisted(() => ({
  auth: { accessToken: "token", user: { id: "1" } },
  acceptOrder: vi.fn(), candidates: vi.fn(), transfer: vi.fn(), search: vi.fn(),
}));
vi.mock("@esports/auth", () => ({ useAuthStore: { getState: () => auth } }));
vi.mock("./order.api", () => ({ acceptOrder, fetchMultiCompanionCandidates: candidates }));
vi.mock("./order-transfer.api", () => ({ respondToTransferTask: transfer }));
vi.mock("@/features/search/api/search.api", () => ({ searchUsers: search }));
const order = { id: "42", multiCompanion: true, multiCompanionCount: 3 };
const task: TransferTask = {
  transferId: "2140000000000000123", roundId: "2140000000000000124", orderId: "42",
  companionClubId: "1000003", multiCompanion: true, multiCompanionCount: 3, taskStatus: "PENDING",
};
const selection = () => {
  const value = useOrderAcceptance.getState().selection;
  expect(value).not.toBeNull();
  return value!;
};
beforeEach(() => {
  vi.resetAllMocks();
  auth.accessToken = "token";
  auth.user.id = "1";
});
afterEach(() => {
  useOrderAcceptance.getState().selection?.finish(false);
  vi.useRealTimers();
});

describe("所有接单入口共用选人流程", () => {
  it("单陪保持直接接单，不传同行名单", async () => {
    await expect(acceptOrderWithTeam({ id: "42" }, "token")).resolves.toBe(true);
    expect(acceptOrder).toHaveBeenCalledExactlyOnceWith("42", "token");
    expect(useOrderAcceptance.getState().selection).toBeNull();
    await expect(acceptTransferTaskWithTeam({ ...task, multiCompanion: false }, "token")).resolves.toBe(true);
    expect(transfer).toHaveBeenCalledExactlyOnceWith("accept", { ...task, multiCompanion: false }, "token");
  });

  it("多陪选择完成前不接单，确认后原子提交名单", async () => {
    const pending = acceptOrderWithTeam(order, "token");
    const sheet = selection();
    expect(sheet.needSelect).toBe(2);
    expect(acceptOrder).not.toHaveBeenCalled();
    candidates.mockResolvedValue([{ userId: 2 }, { userId: 3 }]);
    await expect(sheet.loadCandidates?.()).resolves.toEqual([{ userId: 2 }, { userId: 3 }]);
    expect(candidates).toHaveBeenCalledWith("42", "token");
    await sheet.accept([2, 3]);
    sheet.finish(true);
    await expect(pending).resolves.toBe(true);
    expect(acceptOrder).toHaveBeenCalledExactlyOnceWith("42", "token", [2, 3]);
    expect(useOrderAcceptance.getState().selection).toBeNull();
  });

  it.each(["PUBLIC", "DESIGNATED"] as const)("%s 转单/派单在接单前按本俱乐部搜索并提交同行", async (roundType) => {
    const current = { ...task, roundType };
    const pending = acceptTransferTaskWithTeam(current, "token");
    const sheet = selection();
    expect(transfer).not.toHaveBeenCalled();
    search.mockResolvedValue({ items: [{ userId: 2 }], hasMore: true, nextPage: 2 });
    const signal = new AbortController().signal;
    await sheet.searchCandidates?.("昵称", 1, signal);
    expect(search).toHaveBeenCalledWith("昵称", 1, 20, signal, "1000003");
    expect(candidates).not.toHaveBeenCalled();
    await sheet.accept([2, 3]);
    sheet.finish(true);
    await expect(pending).resolves.toBe(true);
    expect(transfer).toHaveBeenCalledExactlyOnceWith("accept", current, "token", [2, 3]);
  });

  it.each(["普通", "转单"])("%s 取消选人不接单，允许重新打开", async (kind) => {
    const run = () => kind === "普通" ? acceptOrderWithTeam(order, "token") : acceptTransferTaskWithTeam(task, "token");
    const pending = run();
    const old = selection();
    old.finish(false);
    await expect(pending).resolves.toBe(false);
    const again = run();
    expect(selection().id).not.toBe(old.id);
    await expect(old.accept([2, 3])).rejects.toThrow("已取消");
    selection().finish(false);
    await expect(again).resolves.toBe(false);
    expect(acceptOrder).not.toHaveBeenCalled();
    expect(transfer).not.toHaveBeenCalled();
  });

  it("未选齐、重复、自己及非法 ID 都不能提交", async () => {
    const pending = acceptOrderWithTeam(order, "token");
    for (const ids of [[], [2], [2, 2], [1, 2], [0, 2], [2, 3, 4], [2.5, 3]]) {
      await expect(selection().accept(ids)).rejects.toThrow("请选择");
    }
    expect(acceptOrder).not.toHaveBeenCalled();
    selection().finish(false);
    await pending;
  });

  it.each([undefined, 0, 1, 2.5])("多陪人数 %s 不合法时不降级直接接单", async (count) => {
    await expect(acceptOrderWithTeam({ ...order, multiCompanionCount: count }, "token")).rejects.toThrow("人数信息异常");
    expect(acceptOrder).not.toHaveBeenCalled();
  });

  it("请求失败保留弹窗和名单，重新确认可以重试", async () => {
    acceptOrder.mockRejectedValueOnce(new Error("订单已失效"));
    const pending = acceptOrderWithTeam(order, "token");
    const sheet = selection();
    await expect(sheet.accept([2, 3])).rejects.toThrow("订单已失效");
    expect(selection()).toBe(sheet);
    await sheet.accept([2, 3]);
    sheet.finish(true);
    await expect(pending).resolves.toBe(true);
    expect(acceptOrder).toHaveBeenCalledTimes(2);
  });

  it("连点入口和确认只提交一次，不能用旧弹窗再次接单", async () => {
    const pending = acceptOrderWithTeam(order, "token");
    await expect(acceptOrderWithTeam(order, "token")).resolves.toBe(false);
    const sheet = selection();
    let finish!: () => void;
    acceptOrder.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const request = sheet.accept([2, 3]);
    await expect(sheet.accept([2, 3])).rejects.toThrow("勿重复");
    finish();
    await request;
    await expect(sheet.accept([2, 3])).rejects.toThrow("勿重复");
    sheet.finish(true);
    await pending;
    expect(acceptOrder).toHaveBeenCalledOnce();
  });

  it("未发送接单请求不能伪装确认成功", async () => {
    const pending = acceptOrderWithTeam(order, "token");
    selection().finish(true);
    await expect(pending).resolves.toBe(false);
    expect(acceptOrder).not.toHaveBeenCalled();
  });

  it.each(["token", "user"])("选人期间变更 %s，确认时拦截", async (kind) => {
    const pending = acceptOrderWithTeam(order, "token");
    if (kind === "token") { auth.accessToken = "new-token"; } else { auth.user.id = "other"; }
    await expect(selection().accept([2, 3])).rejects.toThrow("登录状态已变化");
    selection().finish(false);
    await pending;
    expect(acceptOrder).not.toHaveBeenCalled();
  });

  it("转单选人过程中到期，在确认时再次校验", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T10:00:00Z"));
    const pending = acceptTransferTaskWithTeam({ ...task, expireTime: "2026-11-27T10:01:00Z" }, "token");
    vi.setSystemTime(new Date("2026-11-27T10:02:00Z"));
    await expect(selection().accept([2, 3])).rejects.toThrow("已结束");
    selection().finish(false);
    await pending;
    expect(transfer).not.toHaveBeenCalled();
  });

  it("转单缺失俱乐部或轮次信息时提示刷新，不使用普通订单详情接口绕过权限", async () => {
    await expect(acceptTransferTaskWithTeam({ ...task, companionClubId: null }, "token")).rejects.toThrow("俱乐部信息缺失");
    await expect(acceptTransferTaskWithTeam({ ...task, roundId: "" }, "token")).rejects.toThrow("任务信息缺失");
    expect(transfer).not.toHaveBeenCalled();
    expect(candidates).not.toHaveBeenCalled();
  });
});
