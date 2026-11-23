import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useEvent, type VideoPlayer, VideoView } from "react-native-video";

import {
  getPreloadedShuttleTransitionPlayer,
  preloadShuttleTransitionVideo,
} from "@/shared/video/shuttle-transition-player";

const VIDEO_TIMEOUT_MS = 10_000;

type ShuttleTransitionVideoProps = {
  onFinished: () => void;
};

export function ShuttleTransitionVideo({
  onFinished,
}: ShuttleTransitionVideoProps) {
  const reduceMotion = useReducedMotion();
  const finishedRef = useRef(false);
  const [player, setPlayer] = useState<VideoPlayer | null>(() =>
    getPreloadedShuttleTransitionPlayer(),
  );

  const finish = useCallback(() => {
    if (finishedRef.current) {
      return;
    }
    finishedRef.current = true;
    onFinished();
  }, [onFinished]);

  useEffect(() => {
    if (reduceMotion) {
      finish();
      return;
    }

    let active = true;
    void preloadShuttleTransitionVideo()
      .then((nextPlayer) => {
        if (!active) {
          return;
        }
        setPlayer(nextPlayer);
      })
      .catch(finish);
    return () => {
      active = false;
    };
  }, [finish, reduceMotion]);

  if (!player) {
    return <ShuttleTransitionBackground />;
  }

  return <ShuttleTransitionPlayer player={player} onFinished={finish} />;
}

type ShuttleTransitionPlayerProps = {
  player: VideoPlayer;
  onFinished: () => void;
};

function ShuttleTransitionPlayer({
  player,
  onFinished,
}: ShuttleTransitionPlayerProps) {
  useEvent(player, "onEnd", onFinished);
  useEvent(player, "onError", onFinished);

  useEffect(() => {
    player.pause();
    player.seekTo(0);
    player.play();
    // 解码失败或结束事件丢失时继续进入目标页，避免用户停在转场画面。
    const timer = setTimeout(onFinished, VIDEO_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
      player.pause();
    };
  }, [onFinished, player]);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <VideoView
        controls={false}
        keepScreenAwake={false}
        player={player}
        pointerEvents="none"
        resizeMode="cover"
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

function ShuttleTransitionBackground() {
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0C0C2E",
  },
});
