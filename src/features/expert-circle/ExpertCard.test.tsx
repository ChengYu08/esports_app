import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GodListItem } from "@/features/god/api/god.api";
import { ExpertCard } from "./ExpertCard";

const mocks = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1 },
}));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("expo-router", () => ({ router: { push: mocks.push } }));
vi.mock("@/shared/ui/FadeInImage", () => ({ FadeInImage: "Image" }));
vi.mock("@/shared/motion/MotionPressable", () => ({ MotionPressable: "Pressable" }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const Text = "Text" as unknown as ElementType;
const item: GodListItem = {
  userId: 123, clubId: 456, nickname: "测试大神", avatar: "https://example.com/avatar.png",
  sex: 0, age: null, signature: "", gameName: "测试游戏", tagName: "明星打手", tagColor: "#9B6A12",
  modeName: "", levelName: "", serviceName: "", onlineStatus: 1, gameStatus: 0,
  price: 12.5, orderCount: 37, voiceUrl: null, voiceDurationSeconds: null,
};
let renderer: ReactTestRenderer;
afterEach(() => { act(() => renderer?.unmount()); vi.clearAllMocks(); });

describe("大神卡片价格布局", () => {
  it("正文显示游戏名称，标签仅放在封面", () => {
    act(() => { renderer = create(<ExpertCard item={item} />); });
    const details = () => renderer.root.findByProps({ testID: "expert-card-details" });
    const cover = () => renderer.root.findByProps({ testID: "expert-card-cover" });
    expect(cover().findAllByType(Text).some((node) => node.props.children === item.tagName)).toBe(true);
    expect(details().findAllByType(Text).some((node) => node.props.children === item.tagName)).toBe(false);
    const game = details().findAllByType(Text).find((node) => node.props.children === item.gameName);
    expect(game?.props.numberOfLines).toBe(1);
    act(() => { renderer.update(<ExpertCard item={{ ...item, tagName: "" }} />); });
    expect(details().props.children).toHaveLength(3);
    expect(cover().findAllByType(Text).some((node) => node.props.children === item.tagName)).toBe(false);
    expect(details().findByProps({ testID: "expert-price-row" })).toBeTruthy();
  });

  it("缺少游戏名称时保留价格对齐所需的空间", () => {
    act(() => { renderer = create(<ExpertCard item={{ ...item, gameName: " " }} />); });
    const details = renderer.root.findByProps({ testID: "expert-card-details" });
    const gameRow = details.props.children[1];
    expect(gameRow.props.style.minHeight).toBe(16);
    expect(gameRow.props.children).toBeNull();
  });

  it("价格与订单数仍来自原始数据，点击保留用户及圈子身份", () => {
    act(() => { renderer = create(<ExpertCard item={item} />); });
    const priceRow = renderer.root.findByProps({ testID: "expert-price-row" });
    const content = priceRow.findAllByType(Text).flatMap((node) => node.props.children);
    expect(content).toContain(12.5);
    expect(content).toContain(37);
    expect(content).toContain(" 钻石起");
    act(() => renderer.root.findByProps({ accessibilityLabel: "查看大神测试大神，测试游戏" }).props.onPress());
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/profile", params: { userId: "123", clubId: "456" },
    });
  });
});
