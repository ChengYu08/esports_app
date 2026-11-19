import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { GestureResponderEvent } from "react-native";

export const HorizontalSwipePriorityContext = createContext<(owner: symbol, acquire: boolean) => void>(() => {});

/** 横向内容触摸期间禁止外层分页，避免筛选栏滑到边缘时切换频道。 */
export function useHorizontalSwipePriority() {
  const setLocked = useContext(HorizontalSwipePriorityContext);
  const [owner] = useState(() => Symbol("horizontal-scroll"));
  useEffect(() => () => setLocked(owner, false), [setLocked, owner]);
  return useMemo(() => ({
    onTouchStart: () => setLocked(owner, true),
    onTouchEnd: (event: GestureResponderEvent) => {
      if (event.nativeEvent.touches.length === 0) {
        setLocked(owner, false);
      }
    },
    onTouchCancel: () => setLocked(owner, false),
  }), [setLocked, owner]);
}
