import type { VideoPlayer } from "react-native-video";

/** 视频源只在这里复用；播放器实例由组件独占，避免路由过渡时跨页面重复挂载原生 View。 */
export const MATCH_FINDING_VIDEO_SOURCE = {
  uri: require("../../../assets/videos/finding.mp4"),
  initializeOnCreation: false,
} as const;

export function configureMatchFindingPlayer(currentPlayer: VideoPlayer) {
  currentPlayer.loop = true;
  currentPlayer.muted = true;
  currentPlayer.playInBackground = false;
  currentPlayer.playWhenInactive = false;
  currentPlayer.disableAudioSessionManagement = true;
}
