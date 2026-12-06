import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { AppState, StyleSheet, type AppStateStatus } from "react-native";
import { useVideoPlayer, VideoView } from "react-native-video";
import { useReducedMotion } from "react-native-reanimated";

import {
  configureMatchFindingPlayer,
  MATCH_FINDING_VIDEO_SOURCE,
} from "@/features/match/match-finding-player";

export function MatchingFindingBackground() {
  const reduceMotion = useReducedMotion();
  const player = useVideoPlayer(
    MATCH_FINDING_VIDEO_SOURCE,
    configureMatchFindingPlayer,
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;

      const syncPlayback = (state: AppStateStatus | null) => {
        if (reduceMotion || state === "background" || state === "inactive") {
          player.pause();
          return;
        }
        player.loop = true;
        player.play();
      };

      player
        .preload()
        .then(() => {
          if (!active) {
            return;
          }
          if (reduceMotion) {
            player.seekTo(0);
          }
          syncPlayback(AppState.currentState);
        })
        .catch(() => undefined);

      const subscription = AppState.addEventListener("change", syncPlayback);
      return () => {
        active = false;
        subscription.remove();
        player.pause();
      };
    }, [player, reduceMotion]),
  );

  return (
    <VideoView
      controls={false}
      keepScreenAwake={false}
      player={player}
      pointerEvents="none"
      resizeMode="cover"
      style={StyleSheet.absoluteFill}
    />
  );
}
