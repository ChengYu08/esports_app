import type { OrderFilter, OrderScope } from "./order.types";
import type { ExamOrderFilter, ExamRole } from "./exam-order-query";

/** 订单页顶部一级 tab：普通订单按范围，考核订单按角色；filters 为该 tab 的二级筛选配置。 */
export type OrderTopTab =
  | { key: string; kind: "scope"; scope: OrderScope; label: string; filters: readonly { value: OrderFilter; label: string }[] }
  | { key: string; kind: "exam"; role: ExamRole; label: string; filters: readonly { value: ExamOrderFilter; label: string }[] }
  | { key: string; kind: "proxy"; dispatchType: "MATCH" | "DESIGNATED"; label: string; filters: readonly { value: ProxyFilter; label: string }[] };

export type ProxyFilter = "all" | "matching" | "paid" | "cancelled" | "expired";
const PROXY_FILTERS: readonly { value: ProxyFilter; label: string }[] = [
  { value: "all", label: "全部" }, { value: "matching", label: "匹配中" },
  { value: "paid", label: "已支付" }, { value: "cancelled", label: "已取消" },
  { value: "expired", label: "已过期" },
];

const SCOPE_FILTERS: Record<OrderScope, readonly { value: OrderFilter; label: string }[]> = {
  dispatch: [
    { value: "grabbing", label: "抢单中" },
    { value: "history", label: "抢单记录" },
  ],
  accept: [
    { value: "all", label: "全部" },
    { value: "inProgress", label: "进行中" },
    { value: "completed", label: "已完成" },
    { value: "cancelled", label: "已取消" },
  ],
  place: [
    { value: "all", label: "全部" },
    { value: "inProgress", label: "进行中" },
    { value: "completed", label: "已完成" },
    { value: "cancelled", label: "已取消" },
  ],
};

const EXAM_FILTERS: readonly { value: ExamOrderFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "pending", label: "待支付" },
  { value: "accepted", label: "待考核" },
  { value: "service", label: "考核中" },
  { value: "completed", label: "考核完成" },
  { value: "canceled", label: "已结束" },
];

/** 考官侧没有自己的待支付订单，隐藏「待支付」筛选。 */
function examFiltersForRole(role: ExamRole): readonly { value: ExamOrderFilter; label: string }[] {
  if (role === "EXAMINER") {
    return EXAM_FILTERS.filter((item) => item.value !== "pending");
  }
  return EXAM_FILTERS;
}

const TAB_DISPATCH: OrderTopTab = { key: "dispatch", kind: "scope", scope: "dispatch", label: "派单中心", filters: SCOPE_FILTERS.dispatch };
const TAB_ACCEPT: OrderTopTab = { key: "accept", kind: "scope", scope: "accept", label: "我的接单", filters: SCOPE_FILTERS.accept };
const TAB_EXAMINER: OrderTopTab = { key: "exam-EXAMINER", kind: "exam", role: "EXAMINER", label: "考官订单", filters: examFiltersForRole("EXAMINER") };
const TAB_PLACE: OrderTopTab = { key: "place", kind: "scope", scope: "place", label: "我的订单", filters: SCOPE_FILTERS.place };
const TAB_EXAMINEE: OrderTopTab = { key: "exam-EXAMINEE", kind: "exam", role: "EXAMINEE", label: "考生订单", filters: examFiltersForRole("EXAMINEE") };

/** 按身份构建顶部 tab 序列，顺序与原顶部栏一致：派单中心 / 我的接单 / 考官订单 / 我的订单 / 考生订单。 */
export function buildOrderTopTabs(isCompanion: boolean, isExaminer: boolean, isReception = false): OrderTopTab[] {
  const tabs: OrderTopTab[] = [];
  if (isCompanion || isReception) {
    tabs.push(TAB_DISPATCH);
  }
  if (isCompanion) {
    tabs.push(TAB_ACCEPT);
  }
  if (isExaminer) {
    tabs.push(TAB_EXAMINER);
  }
  tabs.push(TAB_PLACE, TAB_EXAMINEE);
  tabs.push(
    { key: "proxy-match", kind: "proxy", dispatchType: "MATCH", label: "代客发单", filters: PROXY_FILTERS },
    { key: "proxy-designated", kind: "proxy", dispatchType: "DESIGNATED", label: "代客下单", filters: PROXY_FILTERS },
  );
  return tabs;
}

/** 当前 examRole + scope 状态对应的顶部 tab；找不到（如身份刚变化）返回 undefined。 */
export function matchOrderTopTab(tabs: OrderTopTab[], examRole: ExamRole | null, scope: OrderScope): OrderTopTab | undefined {
  if (examRole) {
    return tabs.find((tab) => tab.kind === "exam" && tab.role === examRole);
  }
  return tabs.find((tab) => tab.kind === "scope" && tab.scope === scope);
}

/** 各范围的默认筛选：派单中心默认「抢单中」，其余默认「全部」。 */
export function defaultScopeFilter(scope: OrderScope): "grabbing" | "all" {
  if (scope === "dispatch") {
    return "grabbing";
  }
  return "all";
}
