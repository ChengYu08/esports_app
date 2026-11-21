import type { ElementType } from "react";
import { createRequire } from "node:module";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("react-native", () => ({
  StyleSheet: {
    absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
    create: <T,>(styles: T) => styles,
    hairlineWidth: 1,
  },
  View: "View",
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  Defs: "Defs",
  G: "G",
  LinearGradient: "LinearGradient",
  Rect: "Rect",
  Stop: "Stop",
}));
vi.mock("@/shared/motion/MotionPressable", () => ({
  MotionPressable: "Pressable",
}));
vi.mock("@/features/match/components/MatchingCountdownText", () => ({
  MatchingCountdownText: () => null,
}));

const nodeRequire = createRequire(import.meta.url);
nodeRequire.extensions[".svg"] = (module) => {
  module.exports = 1;
};
nodeRequire.extensions[".webp"] = (module) => {
  module.exports = 2;
};

const { MatchingWaitingView } = await import("./MatchingWaitingView");
const ImageHost = "Image" as unknown as ElementType;

let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  await act(async () => {
    renderer?.unmount();
  });
  renderer = undefined;
});

describe("MatchingWaitingView", () => {
  it("匹配动画中心展示当前用户头像", async () => {
    const avatarUrl = "https://example.com/current-user-avatar.webp";

    await act(async () => {
      renderer = create(
        <MatchingWaitingView
          countdownText="00:30"
          countdownSec={30}
          avatarUrl={avatarUrl}
        />,
      );
    });

    const images = renderer!.root.findAllByType(ImageHost);
    expect(images.some((image) => image.props.source?.uri === avatarUrl)).toBe(true);
  });

  it("当前用户无头像时显示默认头像", async () => {
    await act(async () => {
      renderer = create(
        <MatchingWaitingView countdownText="00:30" countdownSec={30} />,
      );
    });

    const currentUserAvatar = renderer!.root
      .findAllByType(ImageHost)
      .find((image) => image.props.accessibilityLabel === "当前用户头像");
    expect(currentUserAvatar?.props.source).toBe(2);
  });
});
