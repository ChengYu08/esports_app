import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { AppState, type AppStateStatus } from "react-native";

type BackgroundVideoPlayer = {
  pause: () => void;
  play: () => void;
};

export function useHomeBackgroundVideo(player: BackgroundVideoPlayer) {
  useFocusEffect(
    useCallback(() => {
      const syncPlayback = (state: AppStateStatus | null) => {
        if (state === "background" || state === "inactive") {
          player.pause();
          return;
        }

        player.play();
      };

      syncPlayback(AppState.currentState);
      const subscription = AppState.addEventListener("change", syncPlayback);

      return () => {
        subscription.remove();
        player.pause();
      };
    }, [player]),
  );
}
