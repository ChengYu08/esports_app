import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MatchTabButton } from "./MatchTabButton";

vi.mock("react-native", () => ({ View: "View", Text: "Text", StyleSheet: { create: (value: unknown) => value } }));
vi.mock("@/shared/motion/MotionPressable", () => ({ MotionPressable: "Pressable" }));
vi.mock("@/shared/motion/MotionActivityRing", () => ({ MotionActivityRing: "ActivityRing" }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const host = (name: string) => name as unknown as ElementType;
let renderer: ReactTestRenderer;
afterEach(() => { act(() => renderer?.unmount()); });

describe("匹配按钮动效与操作", () => {
  it("开始匹配文案切换时保持在圆形按钮内容区居中", () => {
    act(() => { renderer = create(<MatchTabButton label="开始匹配" onPress={() => undefined} />); });
    const label = renderer.root.findByType(host("Text"));
    expect(label.props.children).toBe("开始\n匹配");
    expect(label.props.style).toMatchObject({
      width: "100%",
      textAlign: "center",
      textAlignVertical: "center",
      includeFontPadding: false,
    });
  });

  it("偏好未填完时仍显示常态转圈，但不伪装成提交中或允许提交", () => {
    const onPress = vi.fn();
    act(() => { renderer = create(<MatchTabButton label="开始匹配" idle disabled onPress={onPress} />); });
    const button = renderer.root.findByType(host("Pressable"));
    expect(button.props.accessibilityState).toEqual({ disabled: true, busy: false });
    expect(renderer.root.findByType(host("ActivityRing")).props).toMatchObject({ idle: true, active: false });
    act(() => button.props.onPress());
    expect(onPress).not.toHaveBeenCalled();
  });

  it("点击立即且仅触发一次业务回调，同时给转圈反馈", () => {
    const onPress = vi.fn();
    act(() => { renderer = create(<MatchTabButton onPress={onPress} />); });
    act(() => {
      renderer.root.findByType(host("Pressable")).props.onPress();
      expect(onPress).toHaveBeenCalledTimes(1);
    });
    expect(renderer.root.findByType(host("ActivityRing")).props).toMatchObject({ trigger: 1, active: false });
  });

  it.each([{ disabled: true, busy: false }, { disabled: false, busy: true }])(
    "禁用或提交中不接受重复操作：%o",
    (state) => {
      const onPress = vi.fn();
      act(() => { renderer = create(<MatchTabButton {...state} onPress={onPress} />); });
      const button = renderer.root.findByType(host("Pressable"));
      expect(button.props.disabled).toBe(true);
      expect(button.props.accessibilityState).toEqual({ disabled: true, busy: state.busy });
      act(() => button.props.onPress());
      expect(onPress).not.toHaveBeenCalled();
      expect(renderer.root.findByType(host("ActivityRing")).props.active).toBe(state.busy);
    },
  );

  it("提交结束后恢复可用，不重放上一轮点击", () => {
    const onPress = vi.fn();
    act(() => { renderer = create(<MatchTabButton busy onPress={onPress} />); });
    act(() => { renderer.update(<MatchTabButton onPress={onPress} />); });
    expect(renderer.root.findByType(host("Pressable")).props.disabled).toBe(false);
    expect(renderer.root.findByType(host("ActivityRing")).props).toMatchObject({ active: false, trigger: 0 });
    expect(onPress).not.toHaveBeenCalled();
  });
});
