import { create } from "zustand";

type NoGrabLobbyGlobalState = {
  /** 当前派单（老板会话）注册信息；匹配页离开后由全局宿主接管无人接单监测 */
  active: { requestNo: string; token: string } | null;
  /** 匹配中页面是否聚焦：聚焦时由页面本地逻辑负责，全局宿主暂停轮询 */
  matchingFocused: boolean;
  /** 全局宿主弹窗是否打开（匹配页聚焦时自动联动关闭，避免离开后再回匹配页重复弹出） */
  dialogVisible: boolean;
  /** 匹配页的加价、支付及取消确认优先于全局频道引导。 */
  blockingDialog: { requestNo: string; token: string } | null;
  register: (requestNo: string, token: string) => void;
  unregister: (requestNo: string) => void;
  setMatchingFocused: (focused: boolean) => void;
  setDialogVisible: (visible: boolean) => void;
  setDialogBlocked: (requestNo: string, token: string, blocked: boolean) => void;
};

/**
 * 无人接单引导的全局注册表：匹配页挂载时注册当前派单，老板离开匹配页后
 * 由根布局常驻的 NoGrabLobbyHost 接管轮询与弹窗，实现任意页面全局提示。
 * 老板一次只有一个进行中的派单，单槽覆盖注册即可。
 */
export const useNoGrabLobbyGlobalStore = create<NoGrabLobbyGlobalState>((set) => ({
  active: null,
  matchingFocused: false,
  dialogVisible: false,
  blockingDialog: null,
  register: (requestNo, token) => set({ active: { requestNo, token } }),
  unregister: (requestNo) =>
    set((state) => (state.active?.requestNo === requestNo ? { active: null } : {})),
  setMatchingFocused: (focused) =>
    set((state) => ({
      matchingFocused: focused,
      // 回到匹配页时收起全局弹窗并复位状态，避免离开后再次弹出已看过的提示
      dialogVisible: focused ? false : state.dialogVisible,
    })),
  setDialogVisible: (visible) => set({ dialogVisible: visible }),
  setDialogBlocked: (requestNo, token, blocked) => set((state) => {
    if (blocked) {
      return { blockingDialog: { requestNo, token } };
    }
    if (state.blockingDialog?.requestNo === requestNo && state.blockingDialog.token === token) {
      return { blockingDialog: null };
    }
    return {};
  }),
}));
