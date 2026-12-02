import { setAudioSessionManagementDisabled } from "react-native-video";

type SetAudioSessionManagementDisabled = (disabled: boolean) => void;

export function applyVoiceRoomAudioSessionOwnership(
  platform: string,
  ownsAudioSession: boolean,
  setDisabled: SetAudioSessionManagementDisabled,
) {
  if (platform === "ios") {
    setDisabled(ownsAudioSession);
  }
}

/**
 * RTC 存续期间由 Agora 和语聊房原生模块独占管理 iOS 音频会话。
 * Android 通过视频静音避免请求媒体音频焦点，无需切换全局管理器。
 */
export function setVoiceRoomOwnsAudioSession(
  platform: string,
  ownsAudioSession: boolean,
) {
  if (platform !== "ios") {
    return;
  }
  try {
    // 与视频页面共用 ESM 入口，避免 require 再加载一份播放器并重复注册原生视图。
    applyVoiceRoomAudioSessionOwnership(
      platform,
      ownsAudioSession,
      setAudioSessionManagementDisabled,
    );
  } catch (error) {
    console.warn("[voice-room] switch video audio session ownership failed", error);
  }
}
