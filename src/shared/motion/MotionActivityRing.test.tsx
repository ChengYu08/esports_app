import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MotionActivityRing } from "./MotionActivityRing";

const mocks = vi.hoisted(() => ({
  reducedMotion: false,
  onState: (_state: string) => {},
  remove: vi.fn(),
  repeat: vi.fn((value: number) => value),
  timing: vi.fn((value: number, _config?: { duration?: number }) => value),
  cancel: vi.fn(),
}));
vi.mock("react-native", () => ({
  AppState: {
    currentState: "active",
    addEventListener: (_event: string, listener: (state: string) => void) => {
      mocks.onState = listener;
      return { remove: mocks.remove };
    },
  },
}));
vi.mock("react-native-reanimated", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-reanimated")>();
  const { useRef } = await import("react");
  return {
    ...original,
    useSharedValue: (initial: number) => useRef(original.useSharedValue(initial)).current,
    useReducedMotion: () => mocks.reducedMotion,
    withRepeat: mocks.repeat,
    withTiming: mocks.timing,
    cancelAnimation: mocks.cancel,
  };
});

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
beforeEach(() => { mocks.reducedMotion = false; vi.clearAllMocks(); });
afterEach(() => { act(() => renderer?.unmount()); renderer = undefined; });

describe("匹配转圈生命周期", () => {
  it.each([{ active: true, idle: false }, { active: false, idle: true }])("转圈进入后台取消，回前台恢复，卸载释放监听：%o", (state) => {
    act(() => { renderer = create(<MotionActivityRing {...state} />); });
    expect(mocks.repeat).toHaveBeenCalledTimes(1);
    mocks.cancel.mockClear();
    act(() => mocks.onState("background"));
    expect(mocks.cancel).toHaveBeenCalled();
    expect(mocks.repeat).toHaveBeenCalledTimes(1);
    act(() => mocks.onState("active"));
    expect(mocks.repeat).toHaveBeenCalledTimes(2);
    mocks.cancel.mockClear();
    act(() => renderer!.unmount());
    renderer = undefined;
    expect(mocks.remove).toHaveBeenCalledOnce();
    expect(mocks.cancel).toHaveBeenCalled();
  });

  it("普通点击及返回前台都不会启动无限循环", () => {
    act(() => { renderer = create(<MotionActivityRing active={false} trigger={0} />); });
    act(() => { renderer!.update(<MotionActivityRing active={false} trigger={1} />); });
    act(() => mocks.onState("background"));
    act(() => mocks.onState("active"));
    expect(mocks.repeat).not.toHaveBeenCalled();
  });

  it.each([{ active: true, idle: false }, { active: false, idle: true }])("系统减少动态效果开启时，不循环旋转：%o", (state) => {
    mocks.reducedMotion = true;
    act(() => { renderer = create(<MotionActivityRing {...state} />); });
    expect(mocks.repeat).not.toHaveBeenCalled();
  });

  it("常态转速比提交慢，离开匹配页停止常态循环", () => {
    act(() => { renderer = create(<MotionActivityRing active={false} idle />); });
    const idleDuration = mocks.timing.mock.lastCall?.[1]?.duration;
    act(() => { renderer!.update(<MotionActivityRing active idle />); });
    expect(mocks.timing.mock.lastCall?.[1]?.duration).toBeLessThan(idleDuration!);
    mocks.repeat.mockClear();
    mocks.cancel.mockClear();
    act(() => { renderer!.update(<MotionActivityRing active={false} idle={false} />); });
    expect(mocks.repeat).not.toHaveBeenCalled();
    expect(mocks.cancel).toHaveBeenCalled();
  });
});
