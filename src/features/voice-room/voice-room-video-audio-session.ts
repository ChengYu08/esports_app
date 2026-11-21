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
    // 统一使用 ESM 入口，避免与播放器页面的静态导入并存时重复注册 RNCVideoView。
    applyVoiceRoomAudioSessionOwnership(
      platform,
      ownsAudioSession,
      setAudioSessionManagementDisabled,
    );
  } catch (error) {
    console.warn("[voice-room] switch video audio session ownership failed", error);
  }
}
