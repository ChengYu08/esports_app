import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CircleVideoPost } from "@/features/circle/circle-data";
import { CircleVideoPlayer } from "./CircleVideoPlayer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const events = vi.hoisted(() => new Map<string, (...args: never[]) => void>());
const holdsSource = vi.hoisted(() => vi.fn(() => true));
const setPlaying = vi.hoisted(() => vi.fn());
vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  StyleSheet: { absoluteFill: {} },
}));
vi.mock("react-native-video", async () => {
  const { useEffect } = await import("react");
  return {
    VideoView: "VideoView",
    useEvent: (_player: unknown, name: string, handler: (...args: never[]) => void) => {
      useEffect(() => {
        events.set(name, handler);
        return () => { events.delete(name); };
      }, [name, handler]);
    },
  };
});
vi.mock("@/features/circle/circle-player-pool", () => ({ circlePlayerPool: { holdsSource, setPlaying } }));
vi.mock("@/features/circle/circle.api", () => ({ reportCircleVideoPlay: vi.fn() }));

function emit(name: string, ...args: unknown[]) {
  events.get(name)?.(...args as never[]);
}

describe("CircleVideoPlayer 首帧交接", () => {
  beforeEach(() => {
    events.clear();
    holdsSource.mockReturnValue(true);
    setPlaying.mockClear();
  });

  async function setup(
    active = true,
    mixWithVoiceRoom = false,
    currentTime = 0,
  ) {
    const onFirstFrame = vi.fn();
    const player = {
      play: vi.fn(),
      pause: vi.fn(),
      currentTime,
      muted: false,
      mixAudioMode: "auto",
    };
    const render = (nextActive: boolean) => (
      <CircleVideoPlayer
        player={player as unknown as Parameters<typeof CircleVideoPlayer>[0]["player"]}
        slot={0}
        feedId="feed-a"
        post={{ id: "video" } as CircleVideoPost}
        active={nextActive}
        shouldPlay={nextActive}
        mixWithVoiceRoom={mixWithVoiceRoom}
        onFirstFrame={onFirstFrame}
        onError={vi.fn()}
      />
    );
    let renderer: ReactTestRenderer;
    await act(async () => { renderer = create(render(active)); });
    return { onFirstFrame, player, update: async (next: boolean) => {
      await act(async () => { renderer.update(render(next)); });
    }, unmount: async () => { await act(async () => renderer.unmount()); } };
  }

  it("语聊房后台运行时视频与语聊同时出声，不抢占音频焦点", async () => {
    const view = await setup(true, true);
    expect(view.player.muted).toBe(false);
    expect(view.player.mixAudioMode).toBe("mixWithOthers");
    expect(setPlaying).toHaveBeenCalledWith(0, "feed-a", "video", true);
    await view.unmount();
  });

  it("仅播放进度推进时不撤封面，真实首帧到达后才交接", async () => {
    const view = await setup();
    await act(async () => emit("onProgress", { currentTime: 0.2 }));
    expect(view.onFirstFrame).not.toHaveBeenCalled();
    await act(async () => emit("onReadyToDisplay"));
    expect(view.onFirstFrame).toHaveBeenCalledTimes(1);
    await view.unmount();
  });

  it("预加载时记住首帧，激活后即使没有新首帧事件也能交接", async () => {
    const view = await setup(false);
    await act(async () => emit("onReadyToDisplay"));
    expect(view.onFirstFrame).not.toHaveBeenCalled();
    await view.update(true);
    expect(view.onFirstFrame).toHaveBeenCalledTimes(1);
    await view.update(false);
    await view.update(true);
    expect(view.onFirstFrame).toHaveBeenCalledTimes(1);
    await view.unmount();
  });

  it("登录返回复用已有进度的播放器时无需等待新的首帧事件", async () => {
    const view = await setup(true, false, 4.2);

    expect(setPlaying).toHaveBeenCalledWith(0, "feed-a", "video", true);
    expect(view.onFirstFrame).toHaveBeenCalledTimes(1);

    await view.unmount();
  });

  it("换源未完成时旧视频的首帧事件不能撤掉新视频封面", async () => {
    const view = await setup();
    holdsSource.mockReturnValue(false);
    await act(async () => emit("onReadyToDisplay"));
    expect(view.onFirstFrame).not.toHaveBeenCalled();
    holdsSource.mockReturnValue(true);
    await act(async () => emit("onReadyToDisplay"));
    expect(view.onFirstFrame).toHaveBeenCalledTimes(1);
    await view.unmount();
  });
});
