import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => {
  class AnimatedValue {
    stopAnimation() {}
    setValue() {}
  }

  return {
    Animated: {
      Value: AnimatedValue,
      View: "AnimatedView",
      parallel: () => ({ start: (callback?: (result: { finished: boolean }) => void) => callback?.({ finished: true }) }),
      timing: () => ({}),
    },
    Easing: {
      cubic: "cubic",
      quad: "quad",
      in: (value: unknown) => value,
      out: (value: unknown) => value,
    },
    Keyboard: { addListener: () => ({ remove: vi.fn() }) },
    KeyboardAvoidingView: "KeyboardAvoidingView",
    Modal: ({ children }: { children: ReactNode }) => <ModalHost>{children}</ModalHost>,
    Platform: { OS: "ios" },
    Pressable: "Pressable",
    ScrollView: "ScrollView",
    StyleSheet: { absoluteFill: {}, create: <T,>(styles: T) => styles },
    View: "View",
    useWindowDimensions: () => ({ width: 400, height: 800 }),
  };
});
vi.mock("react-native-root-siblings", () => ({
  RootSiblingParent: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock("react-native-reanimated", () => ({
  default: {
    View: "AnimatedView",
    createAnimatedComponent: (component: unknown) => component,
  },
  cancelAnimation: vi.fn(),
  Easing: { bezier: () => "easing" },
  Extrapolation: { CLAMP: "clamp" },
  interpolate: (_value: number, _input: number[], output: number[]) => output[0],
  ReduceMotion: { System: "system" },
  useAnimatedStyle: (factory: () => unknown) => factory(),
  useReducedMotion: () => false,
  useSharedValue: (initial: number) => {
    let current = initial;
    return {
      get: () => current,
      set: (value: number) => {
        current = value;
      },
    };
  },
  withSpring: (value: number) => value,
  withTiming: (value: number) => value,
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (callback: (...args: unknown[]) => unknown, ...args: unknown[]) =>
    callback(...args),
}));
vi.mock("react-native-gesture-handler", () => {
  const gesture = {
    activeOffsetY: () => gesture,
    enabled: () => gesture,
    failOffsetX: () => gesture,
    onEnd: () => gesture,
    onStart: () => gesture,
    onUpdate: () => gesture,
  };
  return {
    Gesture: { Pan: () => gesture },
    GestureDetector: ({ children }: { children: ReactNode }) => <>{children}</>,
  };
});

function ModalHost({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  },
  cancelAnimationFrame: vi.fn(),
});

const { BottomSheet } = await import("./BottomSheet");
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  await act(async () => {
    renderer?.unmount();
  });
  renderer = undefined;
});

describe("BottomSheet 内嵌模式", () => {
  it("在已有原生弹层内渲染时不再创建第二个 Modal", async () => {
    await act(async () => {
      renderer = create(
        <BottomSheet inline visible onClose={vi.fn()}>
          <ViewHost />
        </BottomSheet>,
      );
    });

    expect(renderer!.root.findAllByType(ModalHost)).toHaveLength(0);
    expect(renderer!.root.findAllByType(ViewHost)).toHaveLength(1);
  });
});

function ViewHost() {
  return null;
}
