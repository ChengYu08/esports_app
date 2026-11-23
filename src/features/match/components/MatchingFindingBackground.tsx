import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState, StyleSheet, type AppStateStatus } from "react-native";
import { type VideoPlayer, VideoView } from "react-native-video";
import { useReducedMotion } from "react-native-reanimated";

import {
  getMatchFindingPlayer,
  preloadMatchFindingVideo,
} from "@/features/match/match-finding-player";

export function MatchingFindingBackground() {
  const reduceMotion = useReducedMotion();
  const [player, setPlayer] = useState<VideoPlayer | null>(() =>
    getMatchFindingPlayer(),
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      let currentPlayer: VideoPlayer | null = null;

      const syncPlayback = (state: AppStateStatus | null) => {
        if (!currentPlayer) {
          return;
        }
        if (reduceMotion || state === "background" || state === "inactive") {
          currentPlayer.pause();
          return;
        }
        currentPlayer.loop = true;
        currentPlayer.play();
      };

      void preloadMatchFindingVideo()
        .then((nextPlayer) => {
          if (!active) {
            return;
          }
          currentPlayer = nextPlayer;
          nextPlayer.loop = true;
          setPlayer(nextPlayer);
          if (reduceMotion) {
            nextPlayer.seekTo(0);
          }
          syncPlayback(AppState.currentState);
        })
        .catch(() => undefined);

      const subscription = AppState.addEventListener("change", syncPlayback);
      return () => {
        active = false;
        subscription.remove();
        currentPlayer?.pause();
      };
    }, [reduceMotion]),
  );

  if (!player) {
    return null;
  }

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
