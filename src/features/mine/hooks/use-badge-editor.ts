import { useCallback, useState } from "react";

import { showToast } from "@/shared/ui/app-toast";

import {
  BADGE_WEAR_LIMIT_MESSAGE,
  buildBadgeWearPlan,
  MAX_BADGE_WEAR_COUNT,
  moveBackpackId,
  sortBackpackByOrder,
  type BackpackItem,
  type BadgeWearPlan,
} from "../backpack";
import { useBadgeWearBatch } from "./use-backpack";

/** 批量提交的成功提示：与单个道具「佩戴成功 / 卸下成功」同口径，增减并存时提示保存成功 */
function getBatchResultMessage(plan: BadgeWearPlan): string {
  if (plan.unwear.length > 0 && plan.wear.length > 0) {
    return "保存成功";
  }
  if (plan.unwear.length > 0) {
    return "卸下成功";
  }
  return "佩戴成功";
}

type BadgeDraft = {
  /** 进入编辑或改动时的佩戴基线，用于识别编辑期间服务端状态是否变化 */
  baselineKey: string;
  ids: string[];
};

/**
 * 徽章编辑态（Figma「编辑徽章」）：
 * - 进入编辑时以当前佩戴为基线拷贝一份选择集，「取消」丢弃、「完成」与基线做差量后提交；
 * - 徽章最多佩戴 MAX_BADGE_WEAR_COUNT 枚，超出时提示并拒绝选中（同 PC 端）；
 * - 拖拽只调整选择集顺序：服务端列表不返回佩戴顺序、也没有排序接口，顺序仅在本次浏览内保留。
 */
export function useBadgeEditor(wornItems: readonly BackpackItem[]) {
  const batch = useBadgeWearBatch();
  const applying = batch.isPending;

  /** 会话内的佩戴顺序，仅本地保留 */
  const [orderOverride, setOrderOverride] = useState<string[] | null>(null);
  const orderedWorn = sortBackpackByOrder(wornItems, orderOverride);
  const wornIds = orderedWorn.map((item) => item.id);
  const wornKey = wornIds.join(",");

  const [draft, setDraft] = useState<BadgeDraft | null>(null);
  // 编辑期间基线变化（提交失败后重读、道具失效回收）时，选择集回到服务端佩戴状态
  const editing = draft !== null;
  const selectedIds = draft && draft.baselineKey === wornKey ? draft.ids : wornIds;

  const updateDraft = (ids: string[]) => {
    setDraft({ baselineKey: wornKey, ids });
  };

  const startEdit = () => {
    if (applying) {
      return;
    }
    setDraft({ baselineKey: wornKey, ids: wornIds });
  };

  // 引用保持稳定（随 applying 变化），供返回键拦截等副作用依赖
  const cancelEdit = useCallback(() => {
    if (applying) {
      return;
    }
    setDraft(null);
  }, [applying]);

  const toggle = (id: string) => {
    if (applying) {
      return;
    }
    if (selectedIds.includes(id)) {
      updateDraft(selectedIds.filter((selected) => selected !== id));
      return;
    }
    if (selectedIds.length >= MAX_BADGE_WEAR_COUNT) {
      showToast(BADGE_WEAR_LIMIT_MESSAGE);
      return;
    }
    updateDraft([...selectedIds, id]);
  };

  const reorder = (id: string, toIndex: number) => {
    if (applying) {
      return;
    }
    updateDraft(moveBackpackId(selectedIds, id, toIndex));
  };

  const finish = () => {
    if (applying) {
      return;
    }
    const plan = buildBadgeWearPlan(wornIds, selectedIds);
    // 佩戴没有变化（仅调整过顺序）：无需请求，直接退出编辑
    if (plan.unwear.length === 0 && plan.wear.length === 0) {
      setOrderOverride(selectedIds);
      setDraft(null);
      return;
    }
    batch.mutate(
      { currentIds: wornIds, targetIds: selectedIds },
      {
        onSuccess: () => {
          setOrderOverride(selectedIds);
          setDraft(null);
          showToast(getBatchResultMessage(plan));
        },
        onError: (error) => {
          showToast(error instanceof Error ? error.message : "保存失败，请重试");
        },
      },
    );
  };

  return {
    editing,
    applying,
    selectedIds,
    /** 已佩戴徽章（按会话内顺序排列） */
    wornItems: orderedWorn,
    startEdit,
    cancelEdit,
    toggle,
    reorder,
    finish,
  };
}
