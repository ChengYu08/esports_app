import { VideoPlayer } from "react-native-video";

const shuttleVideo = require("../../../assets/videos/shuttle.mp4");

let player: VideoPlayer | null = null;
let preloadTask: Promise<VideoPlayer> | null = null;

function getOrCreatePlayer(): VideoPlayer {
  if (player) {
    return player;
  }

  player = new VideoPlayer({
    uri: shuttleVideo,
    initializeOnCreation: false,
  });
  player.loop = false;
  player.muted = true;
  player.playInBackground = false;
  player.playWhenInactive = false;
  player.disableAudioSessionManagement = true;
  return player;
}

export function getPreloadedShuttleTransitionPlayer(): VideoPlayer | null {
  return player;
}

export function preloadShuttleTransitionVideo(): Promise<VideoPlayer> {
  const currentPlayer = getOrCreatePlayer();
  if (!preloadTask) {
    preloadTask = currentPlayer.preload().then(() => currentPlayer);
    preloadTask.catch(() => {
      preloadTask = null;
    });
  }
  return preloadTask;
}
