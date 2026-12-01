import { beforeEach, describe, expect, it, vi } from "vitest";

import { applyVoiceRoomAudioSessionOwnership, setVoiceRoomOwnsAudioSession } from "./voice-room-video-audio-session";

const setAudioSessionManagementDisabled = vi.hoisted(() => vi.fn());
vi.mock("react-native-video", () => ({ setAudioSessionManagementDisabled }));

describe("语聊房视频音频会话仲裁", () => {
  beforeEach(() => {
    setAudioSessionManagementDisabled.mockClear();
  });

  it("进房后由 RTC 接管，离房后归还视频播放器", () => {
    applyVoiceRoomAudioSessionOwnership(
      "ios",
      true,
      setAudioSessionManagementDisabled,
    );
    applyVoiceRoomAudioSessionOwnership(
      "ios",
      false,
      setAudioSessionManagementDisabled,
    );

    expect(setAudioSessionManagementDisabled.mock.calls).toEqual([
      [true],
      [false],
    ]);
  });

  it("Android 不切换视频库的全局音频会话管理", () => {
    applyVoiceRoomAudioSessionOwnership(
      "android",
      true,
      setAudioSessionManagementDisabled,
    );

    expect(setAudioSessionManagementDisabled).not.toHaveBeenCalled();
  });

  it("实际进退房入口同步切换共用播放器的音频会话归属", () => {
    setVoiceRoomOwnsAudioSession("ios", true);
    setVoiceRoomOwnsAudioSession("ios", false);

    expect(setAudioSessionManagementDisabled.mock.calls).toEqual([[true], [false]]);
  });

  it("实际 Android 入口不触发 iOS 音频会话管理", () => {
    setVoiceRoomOwnsAudioSession("android", true);
    setVoiceRoomOwnsAudioSession("android", false);

    expect(setAudioSessionManagementDisabled).not.toHaveBeenCalled();
  });
});
