import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ScreenHeader } from "./ScreenHeader";

vi.mock("@fluentui/react-native-icons", () => ({
  ChevronLeft24Regular: "ChevronLeft24Regular",
}));

vi.mock("expo-image", () => ({ Image: "Image" }));

vi.mock("@/shared/motion", () => ({
  MotionPressable: "MotionPressable",
}));

vi.mock("react-native", () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  Text: "Text",
  View: "View",
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const TextHost = "Text" as unknown as ElementType;
const ViewHost = "View" as unknown as ElementType;
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  if (renderer) {
    await act(async () => renderer?.unmount());
  }
  renderer = undefined;
});

describe("公共页头", () => {
  it("按右侧操作区宽度扩大标题安全边距", async () => {
    await act(async () => {
      renderer = create(
        <ScreenHeader
          title="较长的页面标题"
          right={<TextHost>右侧操作</TextHost>}
        />,
      );
    });

    const title = renderer?.root.findAllByType(TextHost).find(
      (node) => node.props.children === "较长的页面标题",
    );
    const titleWrap = title?.parent;
    const rightContent = renderer?.root
      .findAllByType(ViewHost)
      .find((node) => typeof node.props.onLayout === "function");

    expect(titleWrap?.props.style[1].paddingHorizontal).toBe(48);

    await act(async () => {
      rightContent?.props.onLayout({
        nativeEvent: { layout: { width: 88 } },
      });
    });

    expect(titleWrap?.props.style[1].paddingHorizontal).toBe(96);
  });
});
