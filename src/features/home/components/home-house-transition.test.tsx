import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HomeHouseTransition } from "./home-house-transition";

vi.mock("react-native", () => ({
  StyleSheet: {
    absoluteFill: {},
    create: (styles: unknown) => styles,
  },
  View: "View",
}));

vi.mock("react-native-root-siblings", () => ({
  RootSiblingPortal: "RootSiblingPortal",
}));

vi.mock("@/shared/ui/ShuttleTransitionVideo", () => ({
  ShuttleTransitionVideo: "ShuttleTransitionVideo",
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const RootSiblingPortal = "RootSiblingPortal" as unknown as ElementType;
const ShuttleTransitionVideo =
  "ShuttleTransitionVideo" as unknown as ElementType;
const AnimatedView = "AnimatedView" as unknown as ElementType;
const ViewHost = "View" as unknown as ElementType;
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  if (renderer) {
    await act(async () => renderer?.unmount());
  }
  renderer = undefined;
});

describe("首页穿梭动画弹层", () => {
  it("通过根层 Portal 展示转场，避免原生 Modal 阻塞导航", async () => {
    const onFinished = vi.fn();

    await act(async () => {
      renderer = create(
        <HomeHouseTransition visible onFinished={onFinished} />,
      );
    });

    expect(renderer?.root.findByType(RootSiblingPortal)).toBeDefined();
    expect(renderer?.root.findByType(ShuttleTransitionVideo)).toBeDefined();
    const animatedView = renderer?.root.findByType(AnimatedView);
    expect(animatedView?.props.entering).toBeDefined();
    expect(animatedView?.props.exiting).toBeDefined();
    expect(animatedView?.props.pointerEvents).toBe("none");
    expect(renderer?.root.findByType(ViewHost).props.pointerEvents).toBe(
      "box-only",
    );

    await act(async () => {
      renderer?.update(
        <HomeHouseTransition visible={false} onFinished={onFinished} />,
      );
    });

    expect(renderer?.root.findAllByType(ViewHost)).toHaveLength(0);
  });
});
