import { VideoPlayer } from "react-native-video";

const findingVideo = require("../../../assets/videos/finding.mp4");

let player: VideoPlayer | null = null;
let preloadTask: Promise<VideoPlayer> | null = null;

function configurePlayer(currentPlayer: VideoPlayer) {
  currentPlayer.loop = true;
  currentPlayer.muted = true;
  currentPlayer.playInBackground = false;
  currentPlayer.playWhenInactive = false;
  currentPlayer.disableAudioSessionManagement = true;
}

function getOrCreatePlayer(): VideoPlayer {
  if (player) {
    return player;
  }

  player = new VideoPlayer({
    uri: findingVideo,
    initializeOnCreation: false,
  });
  configurePlayer(player);
  return player;
}

export function getMatchFindingPlayer(): VideoPlayer | null {
  return player;
}

export function preloadMatchFindingVideo(): Promise<VideoPlayer> {
  const currentPlayer = getOrCreatePlayer();
  if (!preloadTask) {
    preloadTask = currentPlayer.preload().then(() => {
      // 延迟初始化会重置部分原生播放属性，完成后必须重新应用循环配置。
      configurePlayer(currentPlayer);
      return currentPlayer;
    });
    preloadTask.catch(() => {
      preloadTask = null;
    });
  }
  return preloadTask;
}
