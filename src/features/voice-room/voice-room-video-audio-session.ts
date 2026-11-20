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
    // 仅 iOS RTC 启用时加载，避免其他平台和测试环境提前初始化视频原生模块。
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { setAudioSessionManagementDisabled } = require(
      "react-native-video",
    ) as typeof import("react-native-video");
    applyVoiceRoomAudioSessionOwnership(
      platform,
      ownsAudioSession,
      setAudioSessionManagementDisabled,
    );
  } catch (error) {
    console.warn("[voice-room] switch video audio session ownership failed", error);
  }
}
