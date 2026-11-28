import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";

import { queryClient } from "@/core/query/query-client";

import {
  fetchGradeBenefits,
  fetchGradeProgress,
  fetchMemberInfo,
  type MemberGrade,
  type MemberInfo,
  type MemberProgress,
} from "../api/member.api";
import { memberBenefitsQueryKey } from "../member-benefits";

export type MemberCardStatus = "ready" | "hidden";

// 等级短期内在订单结算后才会变化，5 分钟缓存足够新鲜。
const STALE_TIME = 5 * 60_000;

/**
 * 从会员目录推导卡片所需的等级目标。
 * 口径同 PC 端：目录第一级固定为白银会员，仅用于计算当前等级，不展示卡片。
 */
function resolveCardTargets(info: MemberInfo): {
  isBaseGrade: boolean;
  isMaxGrade: boolean;
  nextGrade?: MemberGrade;
} {
  const grades = info.grades ?? [];
  const currentIndex = grades.findIndex(
    (grade) => String(grade.id) === String(info.currentGrade.id),
  );
  const isBaseGrade = String(info.currentGrade.id) === String(grades[0]?.id);
  // 服务端 Jackson 配置 non_null 序列化，满级（黑钻）的 maxWealth 会被整个
  // 从 JSON 中省略，运行时取到 undefined 而非 null，必须同时判 undefined
  const isMaxGrade =
    info.currentGrade.maxWealth === null ||
    info.currentGrade.maxWealth === undefined;
  const nextGrade =
    currentIndex >= 0 && currentIndex < grades.length - 1
      ? grades[currentIndex + 1]
      : undefined;
  return { isBaseGrade, isMaxGrade, nextGrade };
}

/**
 * 「我的」页面会员等级卡片的数据源。
 * 接口调用口径与 PC 端 useMemberPage 一致：
 * - getMemberInfo 拿当前等级 + 总财富 + 全量等级目录；
 * - 白银会员（目录首级）不展示卡片；满级（maxWealth 缺省）不请求进度与权益数量；
 * - 其余等级并发请求下一等级 gradeProgress 与当前等级 benefits（仅取数量），
 *   权益缓存与会员页共用。
 */
export function useMemberCard(): {
  status: MemberCardStatus;
  info: MemberInfo | null;
  progress: MemberProgress | null;
  unlockedCount: number;
  totalCount: number;
} {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const hasAuth = Boolean(token && userId);

  const infoQuery = useQuery({
    queryKey: ["member-info", userId],
    queryFn: ({ signal }) => fetchMemberInfo(token ?? undefined, signal),
    enabled: hasAuth,
    staleTime: STALE_TIME,
    retry: 1,
  });

  const info = infoQuery.data ?? null;
  const { isBaseGrade, isMaxGrade, nextGrade } = info
    ? resolveCardTargets(info)
    : {
        isBaseGrade: false,
        isMaxGrade: false,
        nextGrade: undefined,
      };
  // 黑钻（满级）与白银卡片没有附属数据展示，不需要额外请求
  const needsExtras = Boolean(info && !isBaseGrade && !isMaxGrade);

  const progressQuery = useQuery({
    queryKey: ["member-grade-progress", userId, nextGrade ? String(nextGrade.id) : ""],
    queryFn: ({ signal }) =>
      fetchGradeProgress(String(nextGrade?.id), token ?? undefined, signal),
    enabled: Boolean(nextGrade && needsExtras && hasAuth),
    staleTime: STALE_TIME,
    retry: 1,
  });

  const currentGradeId = info ? String(info.currentGrade.id) : "";
  const currentBenefitsQuery = useQuery({
    queryKey: memberBenefitsQueryKey(userId, currentGradeId),
    queryFn: ({ signal }) => fetchGradeBenefits(currentGradeId, token ?? undefined, signal),
    enabled: needsExtras && hasAuth,
    staleTime: STALE_TIME,
    retry: 1,
  });

  // hidden：未登录 / 未建档 / 白银 / 接口异常 / 加载中——一律不渲染卡片；
  // ready：数据完整就绪后一次性呈现。加载期间不占位，依赖启动期预热保证
  // 登录用户进入「我的」页时数据已就绪，避免内容跳动。
  let status: MemberCardStatus = "hidden";
  if (info && !infoQuery.isError) {
    if (isBaseGrade) {
      status = "hidden";
    } else if (isMaxGrade) {
      status = "ready";
    } else if (!nextGrade) {
      // 数据异常：非满级却取不到下一等级，无法展示进度，不渲染卡片
      status = "hidden";
    } else if (progressQuery.isError || currentBenefitsQuery.isError) {
      status = "hidden";
    } else if (progressQuery.isSuccess && currentBenefitsQuery.isSuccess) {
      status = "ready";
    }
  }

  return {
    status,
    info,
    progress: progressQuery.data ?? null,
    // 已解锁 X / 总数 N：N = 当前等级 benefits 接口中 gradeBenefits + otherBenefits 之和
    //（即全部权益数，与会员页「等级权益 5/20」口径一致）
    unlockedCount: currentBenefitsQuery.data?.gradeBenefits.length ?? 0,
    totalCount:
      (currentBenefitsQuery.data?.gradeBenefits.length ?? 0) +
      (currentBenefitsQuery.data?.otherBenefits.length ?? 0),
  };
}

/**
 * 启动期预热会员卡片数据（根布局登录后调用）：让用户进入「我的」页时
 * 卡片可直接渲染，避免等接口期间内容跳动。失败静默，进页面后由 useQuery 兜底。
 */
export async function prefetchMemberCard(): Promise<void> {
  const token = useAuthStore.getState().accessToken;
  const userId = useAuthStore.getState().user?.id;
  if (!token || !userId) {
    return;
  }
  try {
    const info = await queryClient.fetchQuery({
      queryKey: ["member-info", userId],
      queryFn: ({ signal }) => fetchMemberInfo(token, signal),
      staleTime: STALE_TIME,
    });
    const { isBaseGrade, isMaxGrade, nextGrade } = resolveCardTargets(info);
    // 白银与满级卡片无附属请求
    if (isBaseGrade || isMaxGrade) {
      return;
    }
    // 同时预热下一等级权益：进入会员页时「下一级可解锁」列表可直接命中缓存
    const prefetchBenefits = (gradeId: string) =>
      queryClient.fetchQuery({
        queryKey: memberBenefitsQueryKey(userId, gradeId),
        queryFn: ({ signal }) => fetchGradeBenefits(gradeId, token, signal),
        staleTime: STALE_TIME,
      });
    await Promise.all([
      nextGrade
        ? queryClient.fetchQuery({
            queryKey: ["member-grade-progress", userId, String(nextGrade.id)],
            queryFn: ({ signal }) =>
              fetchGradeProgress(String(nextGrade.id), token, signal),
            staleTime: STALE_TIME,
          })
        : Promise.resolve(),
      prefetchBenefits(String(info.currentGrade.id)),
      nextGrade ? prefetchBenefits(String(nextGrade.id)) : Promise.resolve(),
    ]);
  } catch {
    // 预热失败不打扰用户
  }
}
