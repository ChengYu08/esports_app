import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CircleVideoPost } from "@/features/circle/circle-data";
import { CircleVideoPlayer } from "./CircleVideoPlayer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const events = vi.hoisted(() => new Map<string, (...args: never[]) => void>());
const holdsSource = vi.hoisted(() => vi.fn(() => true));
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
vi.mock("@/features/circle/circle-player-pool", () => ({ circlePlayerPool: { holdsSource } }));
vi.mock("@/features/circle/circle.api", () => ({ reportCircleVideoPlay: vi.fn() }));

function emit(name: string, ...args: unknown[]) {
  events.get(name)?.(...args as never[]);
}

describe("CircleVideoPlayer 首帧交接", () => {
  beforeEach(() => {
    events.clear();
    holdsSource.mockReturnValue(true);
  });

  async function setup(active = true) {
    const onFirstFrame = vi.fn();
    const player = { play: vi.fn(), pause: vi.fn() };
    const render = (nextActive: boolean) => (
      <CircleVideoPlayer
        player={player as unknown as Parameters<typeof CircleVideoPlayer>[0]["player"]}
        slot={0}
        post={{ id: "video" } as CircleVideoPost}
        active={nextActive}
        shouldPlay={nextActive}
        onFirstFrame={onFirstFrame}
        onError={vi.fn()}
      />
    );
    let renderer: ReactTestRenderer;
    await act(async () => { renderer = create(render(active)); });
    return { onFirstFrame, update: async (next: boolean) => {
      await act(async () => { renderer.update(render(next)); });
    }, unmount: async () => { await act(async () => renderer.unmount()); } };
  }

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
