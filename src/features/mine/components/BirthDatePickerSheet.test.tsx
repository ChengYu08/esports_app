import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { create: <T,>(styles: T) => styles },
  Text: "Text",
  View: "View",
}));

vi.mock("@/shared/ui/BottomSheet", () => ({
  BottomSheet: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const { BirthDatePickerSheet } = await import("./BirthDatePickerSheet");

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const ITEM_HEIGHT = 46;

function scrollEvent(currentIndex: number, targetIndex: number, velocity: number) {
  return {
    nativeEvent: {
      contentOffset: { x: 0, y: currentIndex * ITEM_HEIGHT },
      targetContentOffset: { x: 0, y: targetIndex * ITEM_HEIGHT },
      velocity: { x: 0, y: velocity },
    },
  };
}

let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  await act(async () => {
    renderer?.unmount();
  });
  renderer = undefined;
});

async function renderPicker(onConfirm: (birth: string) => void) {
  await act(async () => {
    renderer = create(
      <BirthDatePickerSheet
        visible
        birth="2000-01-01"
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );
  });

  const yearWheel = renderer!.root.findAll(
    (node) => (node.type as unknown) === "ScrollView",
  )[0];
  const confirm = renderer!.root.findByProps({ accessibilityLabel: "确定" });
  return { yearWheel, confirm };
}

describe("生日滚轮滑动结算", () => {
  it("iOS 快速滑动时等惯性结束后再允许确认", async () => {
    const onConfirm = vi.fn();
    const { yearWheel, confirm } = await renderPicker(onConfirm);
    const firstYear = new Date().getFullYear() - 100;
    const intermediateIndex = 1995 - firstYear;
    const finalIndex = 1990 - firstYear;

    await act(async () => {
      yearWheel.props.onScrollEndDrag(
        scrollEvent(intermediateIndex, finalIndex, -2),
      );
    });
    expect(confirm.props.disabled).toBe(true);
    confirm.props.onPress();
    expect(onConfirm).not.toHaveBeenCalled();

    await act(async () => {
      yearWheel.props.onMomentumScrollEnd(
        scrollEvent(finalIndex, finalIndex, 0),
      );
    });
    expect(confirm.props.disabled).toBe(false);
    confirm.props.onPress();
    expect(onConfirm).toHaveBeenLastCalledWith("1990-01-01");
  });

  it("慢拖没有惯性时在拖拽结束直接更新选中项", async () => {
    const onConfirm = vi.fn();
    const { yearWheel, confirm } = await renderPicker(onConfirm);
    const firstYear = new Date().getFullYear() - 100;
    const targetIndex = 1995 - firstYear;

    await act(async () => {
      yearWheel.props.onScrollEndDrag(scrollEvent(targetIndex, targetIndex, 0));
    });
    confirm.props.onPress();

    expect(onConfirm).toHaveBeenCalledWith("1995-01-01");
  });
});
