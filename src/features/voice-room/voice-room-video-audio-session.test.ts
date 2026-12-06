import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    applyVoiceRoomAudioSessionOwnership,
    setVoiceRoomOwnsAudioSession,
} from "./voice-room-video-audio-session";

const setAudioSessionManagementDisabled = vi.hoisted(() => vi.fn());

vi.mock("react-native-video", () => ({
  setAudioSessionManagementDisabled,
}));

describe("组队房视频音频会话仲裁", () => {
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

  it("iOS 复用已加载的播放器模块切换音频会话", () => {
    setVoiceRoomOwnsAudioSession("ios", true);

    expect(setAudioSessionManagementDisabled).toHaveBeenCalledWith(true);
  });
});
