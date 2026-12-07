import { useAuthStore } from "@esports/auth";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { clearAuthSession } from "@/features/auth/session-persistence";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  fetchGradeBenefits,
  fetchGradeProgress,
  fetchMemberInfo,
  MemberApiError,
  type MemberBenefits,
  type MemberGrade,
  type MemberInfo,
  type MemberProgress,
} from "../api/member.api";
import { groupLockedBenefits, MEMBER_CACHE_STALE_TIME, memberBenefitsQueryKey, memberId } from "../member-benefits";

export type MemberPageStatus = "loading" | "error" | "relogin" | "ready";

const STALE_TIME = MEMBER_CACHE_STALE_TIME;

/** 默认选中等级：当前为首级白银时选中下一级，否则选中当前等级；等级标识非法时返回空串 */
function defaultSelectedId(info: MemberInfo): string {
  try {
    const currentId = memberId(info.currentGrade.id);
    const firstId = memberId(info.grades[0]?.id ?? 0);
    const fallbackId = info.grades[1] ? memberId(info.grades[1].id) : currentId;
    return currentId === firstId ? fallbackId : currentId;
  } catch {
    return "";
  }
}

/**
 * 「我的会员」页面数据源，状态机与 PC 端 useMemberPage 一致：
 * - getMemberInfo 后默认选中当前等级（当前为目录首级白银时默认选中下一级）；
 * - visibleGrades = grades.slice(1)：白银仅作等级计算基准，页面不展示；
 * - 选中 ≤ 当前：拉该等级 benefits，进度按 targetGrade（选中=当前时为下一级）请求；
 * - 选中 > 当前（锁定）：展示所选等级全部权益，并列出更高等级新增权益；
 * - MEMBER_NOT_INITIALIZED → needsRelogin，引导重新登录建档。
 * 各处的权益请求共用 memberBenefitsQueryKey 缓存，同一等级只请求一次。
 */
export function useMemberPage(gradeId?: string): {
  status: MemberPageStatus;
  info: MemberInfo | null;
  visibleGrades: MemberGrade[];
  selectedGrade: MemberGrade | null;
  selectedIsLocked: boolean;
  targetGrade: MemberGrade | null;
  benefits: MemberBenefits | null;
  benefitsLoading: boolean;
  benefitsError: string;
  progress: MemberProgress | null;
  progressLoading: boolean;
  progressError: string;
  infoError: string;
  /** 当前浏览等级的下一等级（已拥有等级视图下展示其完整权益清单） */
  nextGrade: MemberGrade | null;
  previewItems: MemberBenefits["gradeBenefits"];
  currentIndex: number;
  selectedIndex: number;
  selectGrade: (id: string) => void;
  reloadInfo: () => void;
  reloadSelection: () => void;
  relogin: () => void;
} {
  const token = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const hasAuth = Boolean(token && userId);
  const queryClient = useQueryClient();

  const infoQuery = useQuery({
    queryKey: ["member-info", userId],
    queryFn: ({ signal }) => fetchMemberInfo(token ?? undefined, signal),
    enabled: hasAuth,
    staleTime: STALE_TIME,
    retry: 1,
  });
  const info = infoQuery.data ?? null;

  // 默认选中等级（同 PC 端 loadInfo 的选中初始化）：当前为首级白银时选中下一级，否则选中当前等级
  const currentGradeKey = info ? String(info.currentGrade.id) : "";
  const [selection, setSelection] = useState({ currentKey: "", selectedId: "" });
  // 选中等级随「当前等级」重置：把当前等级键与选中 id 放在同一份 state，
  // 渲染期发现键变化时直接重置，避免在 effect 里同步 setState 造成级联渲染
  if (selection.currentKey !== currentGradeKey) {
    setSelection({ currentKey: currentGradeKey, selectedId: info ? defaultSelectedId(info) : "" });
  }
  const selectedId = gradeId ?? selection.selectedId;

  const grades = useMemo(() => info?.grades ?? [], [info]);
  // 白银不展示：可见等级 = 目录去掉首级（同 PC 端 visibleGrades）
  const visibleGrades = useMemo(() => grades.slice(1), [grades]);

  const currentIndex = useMemo(() => {
    if (!info) {
      return -1;
    }
    try {
      const id = memberId(info.currentGrade.id);
      return grades.findIndex((grade) => memberId(grade.id) === id);
    } catch {
      return -1;
    }
  }, [info, grades]);

  const selectedIndex = useMemo(() => {
    if (!info || !selectedId) {
      return -1;
    }
    return grades.findIndex((grade) => {
      try {
        return memberId(grade.id) === selectedId;
      } catch {
        return false;
      }
    });
  }, [info, grades, selectedId]);

  const selectedGrade = selectedIndex >= 0 ? (grades[selectedIndex] ?? null) : null;
  // 进度目标：选中≠当前时为选中等级；选中=当前时为下一等级（同 PC 端 targetGrade）
  const targetGrade = useMemo(() => {
    if (selectedIndex < 0 || currentIndex < 0) {
      return null;
    }
    if (selectedIndex !== currentIndex) {
      return grades[selectedIndex] ?? null;
    }
    return grades[currentIndex + 1] ?? null;
  }, [grades, selectedIndex, currentIndex]);

  const selectedIsLocked = currentIndex >= 0 && selectedIndex > currentIndex;
  // 下一等级：当前浏览等级的后一级
  const nextGrade = selectedIndex >= 0 ? (grades[selectedIndex + 1] ?? null) : null;

  const fetchBenefitsCached = useCallback((gradeId: string) =>
    queryClient.fetchQuery({
      queryKey: memberBenefitsQueryKey(userId, gradeId),
      queryFn: ({ signal }) => fetchGradeBenefits(gradeId, token ?? undefined, signal),
      staleTime: STALE_TIME,
    }), [queryClient, userId, token]);

  const loadBenefits = useCallback(async (index: number): Promise<MemberBenefits> => {
    const gradeId = memberId(grades[index].id);
    if (index <= currentIndex) {
      return fetchBenefitsCached(gradeId);
    }
    const [currentBenefits, ...futureBenefits] = await Promise.all([
      fetchBenefitsCached(memberId(grades[currentIndex].id)),
      ...grades.slice(index).map((grade) => fetchBenefitsCached(memberId(grade.id))),
    ]);
    const grouped = groupLockedBenefits(currentBenefits, futureBenefits, index);
    return { gradeBenefits: futureBenefits[0].gradeBenefits, otherBenefits: grouped.otherBenefits };
  }, [grades, currentIndex, fetchBenefitsCached]);

  useEffect(() => {
    if (gradeId || !hasAuth || selectedIndex < 0 || currentIndex < 0) {
      return;
    }
    for (let index = Math.max(1, selectedIndex - 2); index <= Math.min(grades.length - 1, selectedIndex + 2); index += 1) {
      if (index === selectedIndex) {
        continue;
      }
      const gradeId = memberId(grades[index].id);
      queryClient.prefetchQuery({
        queryKey: ["member-page-benefits-v2", userId, gradeId, currentGradeKey],
        queryFn: () => loadBenefits(index),
        staleTime: STALE_TIME,
      });
      if (index >= currentIndex) {
        const target = index === currentIndex ? grades[index + 1] : grades[index];
        if (target) {
          queryClient.prefetchQuery({
            queryKey: ["member-grade-progress", userId, String(target.id)],
            queryFn: ({ signal }) => fetchGradeProgress(String(target.id), token ?? undefined, signal),
            staleTime: STALE_TIME,
          });
        }
      }
    }
  }, [gradeId, hasAuth, selectedIndex, currentIndex, grades, queryClient, userId, currentGradeKey, loadBenefits, token]);

  const benefitsQuery = useQuery({
    // 聚合结果与「当前等级」相关（锁定分组的参照），当前等级变化时一并失效
    queryKey: ["member-page-benefits-v2", userId, selectedId, currentGradeKey],
    queryFn: async (): Promise<MemberBenefits> => {
      if (!selectedId) {
        throw new Error("未选择会员等级");
      }
      return loadBenefits(selectedIndex);
    },
    enabled: hasAuth && Boolean(info) && Boolean(selectedId) && selectedIndex >= 0 && currentIndex >= 0,
    staleTime: STALE_TIME,
    retry: 1,
  });

  // 当前等级查询下一等级进度；未解锁等级查询所选等级的解锁进度。
  const progressEnabled =
    hasAuth &&
    selectedIndex >= 0 &&
    currentIndex >= 0 &&
    selectedIndex >= currentIndex &&
    Boolean(targetGrade);
  const progressQuery = useQuery({
    queryKey: ["member-grade-progress", userId, targetGrade ? String(targetGrade.id) : ""],
    queryFn: ({ signal }) =>
      fetchGradeProgress(String(targetGrade?.id), token ?? undefined, signal),
    enabled: progressEnabled,
    staleTime: STALE_TIME,
    retry: 1,
  });

  // 下一等级的完整权益清单：设计稿「XX会员可解锁」横滑列表
  const previewEnabled = hasAuth && !selectedIsLocked && nextGrade !== null;
  const previewQuery = useQuery({
    queryKey: memberBenefitsQueryKey(userId, nextGrade ? String(nextGrade.id) : ""),
    queryFn: ({ signal }) => fetchGradeBenefits(String(nextGrade?.id), token ?? undefined, signal),
    enabled: previewEnabled,
    staleTime: STALE_TIME,
    retry: 1,
  });
  const previewItems = useMemo(
    () => (previewEnabled ? previewQuery.data?.gradeBenefits ?? [] : []),
    [previewEnabled, previewQuery.data],
  );

  let status: MemberPageStatus = "loading";
  if (!hasAuth) {
    status = "error";
  } else if (infoQuery.isError) {
    const error = infoQuery.error;
    status =
      error instanceof MemberApiError && error.code === "MEMBER_NOT_INITIALIZED"
        ? "relogin"
        : "error";
  } else if (info && selectedGrade) {
    status = "ready";
  }

  const selectGrade = (id: string) => {
    // 只允许切换到可见等级（同 PC 端 selectGrade 的 visibleGrades 校验）
    const visible = visibleGrades.some((grade) => {
      try {
        return memberId(grade.id) === id;
      } catch {
        return false;
      }
    });
    if (id === selectedId || !visible) {
      return;
    }
    setSelection({ currentKey: currentGradeKey, selectedId: id });
  };

  const reloadInfo = () => {
    void infoQuery.refetch();
  };
  const reloadSelection = () => {
    void benefitsQuery.refetch();
    void progressQuery.refetch();
    void previewQuery.refetch();
  };
  const relogin = () => {
    // 未建档（MEMBER_NOT_INITIALIZED）：清理本地会话后重新登录，
    // 登录成功时服务端会自动建档（同 PC 端 relogin 的登出+拉起登录）。
    queryClient.clear();
    clearAuthSession()
      .catch(() => undefined)
      .finally(() => {
        useAuthStore.getState().clearSession();
        router.replace("/login");
      });
  };

  return {
    status,
    info,
    visibleGrades,
    selectedGrade,
    selectedIsLocked,
    targetGrade,
    benefits: benefitsQuery.data ?? null,
    benefitsLoading: benefitsQuery.isPending,
    benefitsError: benefitsQuery.error instanceof Error ? benefitsQuery.error.message : "",
    progress: progressQuery.data ?? null,
    progressLoading: progressQuery.isPending,
    progressError: progressQuery.error instanceof Error ? progressQuery.error.message : "",
    infoError: infoQuery.error instanceof Error ? infoQuery.error.message : "",
    nextGrade,
    previewItems,
    currentIndex,
    selectedIndex,
    selectGrade,
    reloadInfo,
    reloadSelection,
    relogin,
  };
}
