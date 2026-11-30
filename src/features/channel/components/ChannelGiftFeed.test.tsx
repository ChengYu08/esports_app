import { createRequire } from "node:module";
import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RoomGiftOrder } from "@/features/gift/gift.api";
import { GIFT_COMBO_MS, getChannelGiftFeedback } from "../channel-gift-feedback";

const { animations } = vi.hoisted(() => ({
  animations: [] as { kind: "timing" | "spring"; duration?: number; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[],
}));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("react-native-svg", () => ({ default: "Svg", Text: "SvgText" }));
vi.mock("react-native", () => ({
  View: "View", Text: "Text",
  StyleSheet: { create: <T,>(value: T) => value, absoluteFill: {} },
  useWindowDimensions: () => ({ width: 393 }),
  Easing: { linear: () => undefined, quad: () => undefined, cubic: () => undefined, out: (value: unknown) => value },
  Animated: {
    View: "AnimatedView",
    Value: class {
      setValue() {}
      interpolate() { return 1; }
    },
    timing: (_value: unknown, { duration }: { duration: number }) => {
      const animation = { kind: "timing" as const, duration, start: vi.fn(), stop: vi.fn() };
      animations.push(animation);
      return animation;
    },
    spring: () => {
      const animation = { kind: "spring" as const, start: vi.fn(), stop: vi.fn() };
      animations.push(animation);
      return animation;
    },
  },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const assetRequire = createRequire(import.meta.url);
assetRequire.extensions[".webp"] = (module) => { module.exports = 1; };
const { ChannelGiftComboBanner } = await import("./ChannelGiftComboBanner");
const { ChannelGiftFeedEffects } = await import("./ChannelGiftFeed");

const Svg = "Svg" as ElementType;
let renderer: ReactTestRenderer | undefined;
const sender = { userId: "1", nickname: "盼之电竞-小泽" };
const recipients = [{ userId: "2", nickname: "小菲" }];
const gift = { giftId: "flower", name: "红花", price: 1, iconUrl: "gift.png" };
const order = (id: string, sentAt: number, quantity = 1): RoomGiftOrder => ({ id, sender, recipients, gift, quantity, sentAt });

function Effects({ orders, panelVisible = false, showBubbles = false }: {
  orders: RoomGiftOrder[];
  panelVisible?: boolean;
  showBubbles?: boolean;
}) {
  const { bubbles, combos } = getChannelGiftFeedback(orders);
  return <ChannelGiftFeedEffects
    bubbles={showBubbles ? bubbles : []}
    combos={combos}
    latestGiftAt={orders.at(-1)?.sentAt ?? 0}
    feedLayout={{ y: 300, height: panelVisible ? 12 : 350 }}
    panelVisible={panelVisible}
  />;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
  animations.length = 0;
});
afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  vi.useRealTimers();
});

describe("频道连击浮层", () => {
  it("第十份开始显示，第十一份复用横幅并再次触发数字跳动", async () => {
    const orders = [order("a", 1000, 9)];
    await act(async () => { renderer = create(<Effects orders={orders} />); });
    expect(renderer!.root.findAllByType(ChannelGiftComboBanner)).toHaveLength(0);

    orders.push(order("b", 1200));
    vi.setSystemTime(1200);
    await act(async () => { renderer!.update(<Effects orders={[...orders]} />); });
    const banner = renderer!.root.findByType(ChannelGiftComboBanner);
    expect(renderer!.root.findByType(Svg).props.accessibilityLabel).toBe("×10");
    const previousTimings = animations.filter(({ kind }) => kind === "timing");
    expect(previousTimings).toHaveLength(2);
    expect(previousTimings[0].duration).toBe(GIFT_COMBO_MS);
    expect(renderer!.root.findByProps({ testID: "channel-gift-combo-progress" })).toBeTruthy();

    orders.push(order("c", 1500));
    vi.setSystemTime(1500);
    await act(async () => { renderer!.update(<Effects orders={[...orders]} />); });
    expect(renderer!.root.findByType(ChannelGiftComboBanner)).toBe(banner);
    expect(renderer!.root.findByType(Svg).props.accessibilityLabel).toBe("×11");
    expect(animations.filter(({ kind }) => kind === "spring")).toHaveLength(1);
    for (const animation of previousTimings) {
      expect(animation.stop).toHaveBeenCalledOnce();
    }
    const renewedTimings = animations.filter(({ kind }) => kind === "timing").slice(2);
    expect(renewedTimings).toHaveLength(2);
    expect(renewedTimings[0].duration).toBe(GIFT_COMBO_MS);
    for (const animation of renewedTimings) {
      expect(animation.start).toHaveBeenCalledOnce();
      expect(animation.stop).not.toHaveBeenCalled();
    }

    const animationCount = animations.length;
    await act(async () => { renderer!.update(<Effects orders={[...orders]} />); });
    expect(animations).toHaveLength(animationCount);
  });

  it("续送延长展示时间，停止赠送后自动移除且不再回放", async () => {
    const orders = [order("a", 1000, 9), order("b", 1000)];
    await act(async () => { renderer = create(<Effects orders={orders} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    orders.push(order("c", Date.now()));
    await act(async () => { renderer!.update(<Effects orders={[...orders]} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(renderer!.root.findAllByType(ChannelGiftComboBanner)).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(GIFT_COMBO_MS - 1000 + 1); });
    expect(renderer!.root.findAllByType(ChannelGiftComboBanner)).toHaveLength(0);
    await act(async () => { renderer!.update(<Effects orders={[...orders]} />); });
    expect(renderer!.root.findAllByType(ChannelGiftComboBanner)).toHaveLength(0);
  });

  it("展开送礼面板后在消息区底边向上排，气泡与连击保留且不中断动画", async () => {
    const orders = [order("a", 1000, 10)];
    await act(async () => { renderer = create(<Effects orders={orders} showBubbles />); });
    const byId = (testID: string) => renderer!.root.findByProps({ testID });
    expect(byId("channel-gift-effects").props.style.at(-1)).toEqual({ top: 300, height: 350 });
    const bubble = byId("channel-gift-bubble");
    const banner = renderer!.root.findByType(ChannelGiftComboBanner);
    const animationCount = animations.length;

    await act(async () => { renderer!.update(<Effects orders={orders} showBubbles panelVisible />); });
    expect(byId("channel-gift-effects").props.style.at(-1)).toEqual({ top: 0, height: 312 });
    expect(byId("channel-gift-effects").props.pointerEvents).toBe("none");
    expect(byId("channel-gift-effects-stack").props.style.at(-1)).toEqual({ bottom: 4 });
    expect(byId("channel-gift-bubble")).toBe(bubble);
    expect(renderer!.root.findByType(ChannelGiftComboBanner)).toBe(banner);
    expect(animations).toHaveLength(animationCount);
  });

  it("切房卸载清理连击计时器并停止全部动画", async () => {
    await act(async () => { renderer = create(<Effects orders={[order("a", 1000, 9), order("b", 1000)]} />); });
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => { renderer!.unmount(); });
    renderer = undefined;
    expect(vi.getTimerCount()).toBe(0);
    expect(animations).not.toHaveLength(0);
    for (const animation of animations) {
      expect(animation.stop).toHaveBeenCalledOnce();
    }
  });
});
