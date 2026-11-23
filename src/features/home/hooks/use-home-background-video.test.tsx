import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useHomeBackgroundVideo } from "./use-home-background-video";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const appState = vi.hoisted(() => {
  let listener: ((state: "active" | "background" | "inactive") => void) | undefined;
  const remove = vi.fn();

  return {
    currentState: "active" as "active" | "background" | "inactive",
    emit(state: "active" | "background" | "inactive") {
      this.currentState = state;
      listener?.(state);
    },
    addEventListener: vi.fn(
      (_event: string, nextListener: typeof listener) => {
        listener = nextListener;
        return { remove };
      },
    ),
    reset() {
      this.currentState = "active";
      listener = undefined;
      remove.mockReset();
      this.addEventListener.mockClear();
    },
    remove,
  };
});

vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");

  return {
    useFocusEffect: (callback: () => void | (() => void)) => {
      useEffect(callback, [callback]);
    },
  };
});

vi.mock("react-native", () => ({
  AppState: {
    addEventListener: appState.addEventListener,
    get currentState() {
      return appState.currentState;
    },
  },
}));

let renderer: ReactTestRenderer | undefined;

function Harness({ player }: {
  player: { pause: () => void; play: () => void };
}) {
  useHomeBackgroundVideo(player);
  return null;
}

beforeEach(() => {
  appState.reset();
});

afterEach(async () => {
  if (renderer) {
    await act(async () => renderer?.unmount());
  }
  renderer = undefined;
});

describe("首页背景视频生命周期", () => {
  it("应用恢复前台时继续播放", async () => {
    const player = {
      pause: vi.fn(),
      play: vi.fn(),
    };

    await act(async () => {
      renderer = create(<Harness player={player} />);
    });
    expect(player.play).toHaveBeenCalledTimes(1);

    await act(async () => {
      appState.emit("inactive");
    });
    expect(player.pause).toHaveBeenCalledTimes(1);

    await act(async () => {
      appState.emit("active");
    });
    expect(player.play).toHaveBeenCalledTimes(2);
  });
});
