import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HomeVideoHotspots } from "./home-video-hotspots";

vi.mock("react-native", () => ({
  Pressable: "Pressable",
  StyleSheet: {
    absoluteFill: {},
    create: (styles: unknown) => styles,
  },
  View: "View",
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const PressableHost = "Pressable" as unknown as ElementType;
const ViewHost = "View" as unknown as ElementType;
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  if (renderer) {
    await act(async () => renderer?.unmount());
  }
  renderer = undefined;
});

describe("首页视频热区", () => {
  it("把全部 IP 热区映射到对应点击动作", async () => {
    const onGameClubPress = vi.fn();
    const onPanzhiClubPress = vi.fn();
    const onGameGodPress = vi.fn();
    const onRankingPress = vi.fn();
    const onQuickMatchPress = vi.fn();

    await act(async () => {
      renderer = create(
        <HomeVideoHotspots
          onGameClubPress={onGameClubPress}
          onPanzhiClubPress={onPanzhiClubPress}
          onGameGodPress={onGameGodPress}
          onRankingPress={onRankingPress}
          onQuickMatchPress={onQuickMatchPress}
        />,
      );
    });

    await act(async () => {
      renderer?.root.findByType(ViewHost).props.onLayout({
        nativeEvent: { layout: { width: 390, height: 800 } },
      });
    });

    const hotspots = renderer?.root.findAllByType(PressableHost) ?? [];
    expect(hotspots).toHaveLength(8);
    expect(hotspots[1]?.props.accessibilityLabel).toBe("进入游戏俱乐部");
    hotspots.forEach((hotspot) => hotspot.props.onPress());

    expect(onGameClubPress).toHaveBeenCalledTimes(1);
    expect(onPanzhiClubPress).toHaveBeenCalledTimes(1);
    expect(onGameGodPress).toHaveBeenCalledTimes(1);
    expect(onRankingPress).toHaveBeenCalledTimes(1);
    expect(onQuickMatchPress).toHaveBeenCalledTimes(4);
    hotspots.forEach((hotspot) => {
      const frame = hotspot.props.style[1];
      expect(frame.width).toBeGreaterThanOrEqual(44);
      expect(frame.height).toBeGreaterThanOrEqual(44);
    });
  });
});
