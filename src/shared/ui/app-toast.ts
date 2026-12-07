import Toast from "react-native-root-toast";

import type { ToastOptions } from "react-native-root-toast";
import { create } from "zustand";

export const toastDurations = Toast.durations;

export function getToastOptions(options?: ToastOptions): ToastOptions {
  return {
    duration: Toast.durations.SHORT,
    position: Toast.positions.CENTER,
    ...options,
    backgroundColor: "rgba(0, 0, 0, 0.7)",
    opacity: 1,
    shadow: false,
  };
}

type GlobalToast = { id: number; message: string; options: ToastOptions; icon?: "success" };

export const useGlobalToast = create<{ toast: GlobalToast | null }>(() => ({
  toast: null,
}));

let nextToastId = 0;

function pushGlobalToast(message: string, options: ToastOptions, icon?: "success") {
  useGlobalToast.setState({
    toast: { id: ++nextToastId, message, options, icon },
  });
}

/**
 * 普通提示：与成功提示统一由根布局宿主（AppToastHost）渲染。
 * 直连 Toast.show 的兄弟节点不带 zIndex，会被频道大厅窗口（zIndex 90）等根级浮层压住，
 * 语聊房内所有提示（开闭麦、复制分享链接等）都因此不可见，收口到带层级的宿主后修复。
 */
export function showToast(message: string, options?: ToastOptions) {
  pushGlobalToast(message, getToastOptions(options));
}

/** 成功后需要关闭弹窗或切换页面时，交由根布局展示，避免随原页面一起卸载。 */
export function showGlobalToast(message: string, options?: ToastOptions) {
  pushGlobalToast(message, getToastOptions({ duration: toastDurations.LONG, ...options }));
}

/**
 * 原生 Modal（BottomSheet 等）打开期间的提示：根布局宿主会被 Modal 挡住，
 * 这里直接挂到弹窗内的 RootSiblingParent（BottomSheet 已包裹）上展示。
 * 仅在弹窗存活期间调用，弹窗卸载后提示随之消失。
 */
export function showOverlayToast(message: string, options?: ToastOptions) {
  Toast.show(message, getToastOptions(options));
}

/** 带成功标志的提示（图标 + 文案），同样交由根布局展示。 */
export function showSuccessToast(message: string, options?: ToastOptions) {
  pushGlobalToast(message, getToastOptions({ duration: toastDurations.LONG, ...options }), "success");
}

export function clearGlobalToast(id: number) {
  if (useGlobalToast.getState().toast?.id === id) {
    useGlobalToast.setState({ toast: null });
  }
}
