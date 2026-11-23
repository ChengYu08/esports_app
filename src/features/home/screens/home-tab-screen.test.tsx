import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

require.extensions[".mp4"] = (module) => {
  module.exports = 1;
};

vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  StyleSheet: {
    absoluteFill: {},
    create: <T,>(styles: T) => styles,
  },
  View: "View",
}));
vi.mock("@/features/home/components/home-house-transition", () => ({
  HomeHouseTransition: "HomeHouseTransition",
}));
vi.mock("@/features/home/components/home-video-hotspots", () => ({
  HomeVideoHotspots: "HomeVideoHotspots",
}));
vi.mock("@/features/home/hooks/use-home-background-video", () => ({
  useHomeBackgroundVideo: vi.fn(),
}));
vi.mock("@/features/home/hooks/use-home-hotspot-navigation", () => ({
  useHomeHotspotNavigation: () => ({
    openGameClub: vi.fn(),
    openPanzhiClub: vi.fn(),
    openGameGod: vi.fn(),
    openRanking: vi.fn(),
    openQuickMatch: vi.fn(),
    houseTransitionVisible: false,
    finishHouseTransition: vi.fn(),
  }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const VideoViewHost = "VideoView" as unknown as ElementType;
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  if (renderer) {
    await act(async () => renderer?.unmount());
  }
  renderer = undefined;
});

describe("首页视频点击层", () => {
  it("Android 使用可与热区正常叠放的 TextureView", async () => {
    const { default: HomeTabScreen } = await import("../../../app/(tabs)/index");

    await act(async () => {
      renderer = create(<HomeTabScreen />);
    });

    const videoView = renderer?.root.findByType(VideoViewHost);
    expect(videoView?.props.surfaceType).toBe("texture");
    expect(videoView?.props.pointerEvents).toBe("none");
  });
});
