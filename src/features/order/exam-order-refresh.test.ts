import { afterEach, expect, it, vi } from "vitest";
import { QueryObserver } from "@tanstack/react-query";
import { queryClient } from "@/core/query/query-client";

vi.mock("@/core/network/api-client", () => ({ apiClient: vi.fn() }));
const { apiClient } = await import("@/core/network/api-client");
const { refreshExamOrderAfterAction } = await import("./exam-order-refresh");
type ExamOrder = Awaited<typeof import("./exam-order.api")>["ExamOrder"];

type Page = { records: Partial<ExamOrder>[]; hasMore: boolean };
type Cache = { pages: Page[]; pageParams: number[] };
const seed = (records: Partial<ExamOrder>[]): Cache => ({ pages: [{ records, hasMore: false }], pageParams: [1] });
const accepted = { id: 7, orderStatus: "ACCEPTED", totalPrice: 400 };
afterEach(() => { queryClient.clear(); vi.resetAllMocks(); });

it("考官拒单后即使列表重拉仍是旧状态，也以详情为准更新卡片", async () => {
  const examinerAll = ["exam-orders", 51, "EXAMINER", "all"];
  queryClient.setQueryData(examinerAll, seed([{ ...accepted }]));
  // 当前列表处于激活状态：失效后会用该 queryFn 重拉，模拟列表接口仍返回旧状态 ACCEPTED
  const fetchPage = vi.fn(async () => seed([{ ...accepted }]));
  const observer = new QueryObserver(queryClient, { queryKey: examinerAll, queryFn: fetchPage });
  const unsubscribe = observer.subscribe(() => {});
  vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: { id: 7, orderStatus: "CANCELLED" } });

  await refreshExamOrderAfterAction(7, "test-session");
  const records = queryClient.getQueryData<Cache>(examinerAll)!.pages[0].records;
  expect(records).toHaveLength(1);
  expect(records[0].orderStatus).toBe("CANCELLED");
  expect(fetchPage).toHaveBeenCalledTimes(1);
  expect(apiClient).toHaveBeenCalledWith(expect.stringContaining("orderId=7"), expect.objectContaining({ token: "test-session" }));
  unsubscribe();
});

it("考生取消后订单从不匹配的筛选移除，全部筛选保留并更新状态", async () => {
  const examineeAll = ["exam-orders", 51, "EXAMINEE", "all"];
  const examineeAccepted = ["exam-orders", 51, "EXAMINEE", "accepted"];
  queryClient.setQueryData(examineeAll, seed([{ ...accepted }]));
  queryClient.setQueryData(examineeAccepted, seed([{ ...accepted }]));
  vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: { id: 7, orderStatus: "CANCELLED" } });

  await refreshExamOrderAfterAction(7, "test-session");
  expect(queryClient.getQueryData<Cache>(examineeAll)!.pages[0].records).toHaveLength(1);
  expect(queryClient.getQueryData<Cache>(examineeAll)!.pages[0].records[0].orderStatus).toBe("CANCELLED");
  expect(queryClient.getQueryData<Cache>(examineeAccepted)!.pages[0].records).toHaveLength(0);
});

it("开始考核后订单从待考核筛选消失，留在全部筛选并变为考核中", async () => {
  const examinerAll = ["exam-orders", 51, "EXAMINER", "all"];
  const examinerAccepted = ["exam-orders", 51, "EXAMINER", "accepted"];
  queryClient.setQueryData(examinerAll, seed([{ ...accepted }]));
  queryClient.setQueryData(examinerAccepted, seed([{ ...accepted }]));
  vi.mocked(apiClient).mockResolvedValue({ code: "SUCCESS", data: { id: 7, orderStatus: "IN_SERVICE" } });

  await refreshExamOrderAfterAction(7, "test-session");
  expect(queryClient.getQueryData<Cache>(examinerAll)!.pages[0].records[0].orderStatus).toBe("IN_SERVICE");
  expect(queryClient.getQueryData<Cache>(examinerAccepted)!.pages[0].records).toHaveLength(0);
});

it("详情刷新失败时保留缓存原状态", async () => {
  const examinerAll = ["exam-orders", 51, "EXAMINER", "all"];
  queryClient.setQueryData(examinerAll, seed([{ ...accepted }]));
  vi.mocked(apiClient).mockRejectedValue(new Error("网络异常"));

  await expect(refreshExamOrderAfterAction(7, "test-session")).rejects.toThrow("网络异常");
  expect(queryClient.getQueryData<Cache>(examinerAll)!.pages[0].records[0].orderStatus).toBe("ACCEPTED");
});

it("传入 fresh 详情时不再发起详情请求", async () => {
  const examinerAll = ["exam-orders", 51, "EXAMINER", "all"];
  queryClient.setQueryData(examinerAll, seed([{ ...accepted }]));

  await refreshExamOrderAfterAction(7, "test-session", { id: 7, orderStatus: "CANCELLED" });
  expect(apiClient).not.toHaveBeenCalled();
  expect(queryClient.getQueryData<Cache>(examinerAll)!.pages[0].records[0].orderStatus).toBe("CANCELLED");
});
