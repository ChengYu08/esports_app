import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageOverview } from "./MessageOverview";
import type { MessageListItemModel } from "../message.types";

vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1 },
}));
vi.mock("@fluentui/react-native-icons", () => ({ Search20Regular: "SearchIcon" }));
vi.mock("@/shared/motion/MotionBadge", () => ({ MotionBadge: "Badge" }));
vi.mock("@/shared/motion/MotionPressable", () => ({ MotionPressable: "Pressable" }));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "Image" }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const shortcuts: [MessageListItemModel, MessageListItemModel] = [
  { id: "rc_p_50000000", kind: "conversation", title: "平台通知", preview: "平台新消息", time: "", avatar: 1, unreadCount: 2 },
  { id: "rc_p_50000002", kind: "conversation", title: "订单助手", preview: "订单新消息", time: "", avatar: 2 },
];
let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
});

describe("消息概览的公共通知布局", () => {
  it("独立消息页默认仍显示通知入口与搜索", () => {
    const onShortcutPress = vi.fn();
    act(() => {
      renderer = create(<MessageOverview shortcuts={shortcuts} onSearch={vi.fn()} onShortcutPress={onShortcutPress} />);
    });
    const buttons = renderer!.root.findAllByType("Pressable" as unknown as ElementType);
    expect(buttons).toHaveLength(3);
    act(() => buttons[0].props.onPress());
    expect(onShortcutPress).toHaveBeenCalledWith(shortcuts[0]);
  });

  it("圈友页隐藏重复通知时，聊天搜索仍能使用", () => {
    const onSearch = vi.fn();
    act(() => {
      renderer = create(<MessageOverview shortcuts={shortcuts} showShortcuts={false} onSearch={onSearch} onShortcutPress={vi.fn()} />);
    });
    const buttons = renderer!.root.findAllByType("Pressable" as unknown as ElementType);
    expect(buttons).toHaveLength(1);
    expect(buttons[0].props.accessibilityLabel).toBe("搜索聊天用户");
    act(() => buttons[0].props.onPress());
    expect(onSearch).toHaveBeenCalledOnce();
  });
});
