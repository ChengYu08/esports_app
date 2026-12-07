import { useEvent, VideoView } from "react-native-video";
import { useCallback, useEffect, useRef } from "react";
import { Platform, StyleSheet } from "react-native";

import type { CircleVideoPost } from "@/features/circle/circle-data";
import { circlePlayerPool, type CirclePoolSlot } from "@/features/circle/circle-player-pool";
import { reportCircleVideoPlay } from "@/features/circle/circle.api";

type CircleVideoPlayerProps = {
  /** 池分配的播放器实例；父级保证非空才渲染本组件。 */
  player: NonNullable<ReturnType<typeof circlePlayerPool.getPlayer>>;
  slot: CirclePoolSlot;
  feedId: string;
  post: CircleVideoPost;
  active: boolean;
  shouldPlay: boolean;
  mixWithVoiceRoom: boolean;
  token?: string;
  /** 当前视图真实首帧就绪后回调。 */
  onFirstFrame: () => void;
  onError: () => void;
};

/** VideoPlayer 是命令式原生对象，属性写入集中在组件外避免被当作 React props 修改。 */
function applyPlayerAudioPolicy(
  player: CircleVideoPlayerProps["player"],
  mixWithVoiceRoom: boolean,
) {
  // 先切混音策略再打开音轨，避免正在播放的 Android 播放器短暂抢占 RTC 音频焦点。
  player.mixAudioMode = mixWithVoiceRoom ? "mixWithOthers" : "auto";
  player.muted = false;
}

export function CircleVideoPlayer({
  player,
  slot,
  feedId,
  post,
  active,
  shouldPlay,
  mixWithVoiceRoom,
  token,
  onFirstFrame,
  onError,
}: CircleVideoPlayerProps) {
  const playedMs = useRef(0);
  const lastProgressAt = useRef<number | null>(null);
  const reported = useRef(false);
  const isPlayingRef = useRef(false);
  const frameShownRef = useRef(false);
  const frameReadyRef = useRef(false);

  const revealFirstFrame = useCallback(() => {
    if (
      !active ||
      !frameReadyRef.current ||
      frameShownRef.current ||
      !circlePlayerPool.holdsSource(slot, post.id)
    ) {
      return;
    }
    frameShownRef.current = true;
    onFirstFrame();
  }, [active, onFirstFrame, post.id, slot]);

  const handleReadyToDisplay = useCallback(() => {
    if (!circlePlayerPool.holdsSource(slot, post.id)) {
      return;
    }
    // 预加载期间也记录首帧，激活时不再依赖进度事件猜测画面是否已显示。
    frameReadyRef.current = true;
    revealFirstFrame();
  }, [post.id, revealFirstFrame, slot]);

  const handleProgress = useCallback(
    (progress: { currentTime: number }) => {
      const now = Date.now();
      if (active && isPlayingRef.current && lastProgressAt.current !== null) {
        const elapsed = now - lastProgressAt.current;
        if (elapsed > 0 && elapsed <= 1500) {
          playedMs.current += elapsed;
        }
        if (!reported.current && playedMs.current >= 3000 && token) {
          reported.current = true;
          void reportCircleVideoPlay({
            videoId: post.id,
            durationMs: Math.round(playedMs.current),
            token,
          });
        }
      }
      lastProgressAt.current = Number.isFinite(progress.currentTime) ? now : null;
    },
    [active, post.id, token],
  );

  const handlePlaybackState = useCallback(
    (state: { isPlaying: boolean; isBuffering: boolean }) => {
      const playing = state.isPlaying && !state.isBuffering;
      isPlayingRef.current = playing;
      if (!playing) {
        lastProgressAt.current = null;
      }
    },
    [],
  );

  // useEvent 以 player 实例为依赖，池换绑后自动重订阅
  useEvent(player, "onReadyToDisplay", handleReadyToDisplay);
  useEvent(player, "onProgress", handleProgress);
  useEvent(player, "onPlaybackStateChange", handlePlaybackState);
  useEvent(player, "onError", onError);

  useEffect(() => {
    // 登录等普通路由返回时会复用同源播放器；已有播放进度说明首帧此前已展示，
    // 新挂载的 VideoView 不一定再次发送首帧事件，需要直接恢复封面交接状态。
    if (
      player.currentTime > 0 &&
      circlePlayerPool.holdsSource(slot, post.id)
    ) {
      frameReadyRef.current = true;
    }
    // 同一视图在播放窗口内切换激活状态时，保留已经显示的画面。
    revealFirstFrame();
  }, [player, post.id, revealFirstFrame, slot]);

  useEffect(() => {
    // 语聊房存续时让视频与 RTC 混音，两路声音同时保留。
    if (active && shouldPlay) {
      applyPlayerAudioPolicy(player, mixWithVoiceRoom);
      circlePlayerPool.setPlaying(slot, feedId, post.id, true);
    } else {
      circlePlayerPool.setPlaying(slot, feedId, post.id, false);
      lastProgressAt.current = null;
    }
  }, [active, feedId, mixWithVoiceRoom, player, post.id, shouldPlay, slot]);

  useEffect(
    () => () => {
      if (!reported.current && playedMs.current >= 3000 && token) {
        void reportCircleVideoPlay({
          videoId: post.id,
          durationMs: Math.round(playedMs.current),
          token,
        });
      }
    },
    [post.id, token],
  );

  // 仍始终渲染 VideoView：窗口内卡片的绑定在翻页时不变，surface 提前建立
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      // 等比完整显示视频，封面使用相同模式，避免首帧切换时画面尺寸突变
      resizeMode="contain"
      controls={false}
      keepScreenAwake={false}
      surfaceType={Platform.OS === "android" ? "texture" : undefined}
      pointerEvents="none"
    />
  );
}
