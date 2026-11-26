import { useEffect } from "react";
import { AppState } from "react-native";

export function useOrderForegroundRefresh(enabled: boolean, refetch: (options: { cancelRefetch: boolean }) => Promise<unknown>) {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let lastState = AppState.currentState;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && lastState !== "active") {
        void refetch({ cancelRefetch: false });
      }
      lastState = state;
    });
    return () => subscription.remove();
  }, [enabled, refetch]);
}
