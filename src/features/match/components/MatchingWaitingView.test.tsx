import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MatchingWaitingView } from "./MatchingWaitingView";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("react-native", () => ({
  StyleSheet: {
    create: <T,>(styles: T) => styles,
  },
  View: "View",
}));

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock("@/shared/motion/MotionPressable", () => ({
  MotionPressable: "Pressable",
}));

vi.mock("@/features/match/components/MatchingCountdownText", () => ({
  MatchingCountdownText: "MatchingCountdownText",
}));

const CountdownHost = "MatchingCountdownText" as unknown as ElementType;
const PressableHost = "Pressable" as unknown as ElementType;

let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  await act(async () => {
    renderer?.unmount();
  });
  renderer = undefined;
});

describe("MatchingWaitingView", () => {
  it("展示匹配倒计时", async () => {
    await act(async () => {
      renderer = create(
        <MatchingWaitingView countdownText="00:30" countdownSec={30} />,
      );
    });

    const countdown = renderer!.root.findByType(CountdownHost);
    expect(countdown.props.countdownText).toBe("00:30");
    expect(countdown.props.seconds).toBe(30);
  });

  it("保留取消匹配操作", async () => {
    const onCancel = vi.fn();
    await act(async () => {
      renderer = create(
        <MatchingWaitingView
          countdownText="00:30"
          countdownSec={30}
          onCancel={onCancel}
        />,
      );
    });

    const cancelButton = renderer!.root.findByType(PressableHost);
    expect(cancelButton.props.accessibilityLabel).toBe("取消匹配");
    act(() => cancelButton.props.onPress());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
