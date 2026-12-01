import { createRequire } from "node:module";
import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RoomGiftOrder } from "@/features/gift/gift.api";
import { GIFT_BUBBLE_MS, GIFT_COMBO_MS, getChannelGiftFeedback } from "../channel-gift-feedback";

const { animations } = vi.hoisted(() => ({
  animations: [] as { kind: "timing" | "spring"; duration?: number; value?: { setValue: ReturnType<typeof vi.fn> }; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[],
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
      setValue = vi.fn();
      interpolate(config: unknown) { return config; }
    },
    timing: (value: { setValue: ReturnType<typeof vi.fn> }, { duration }: { duration: number }) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const animation = { kind: "timing" as const, duration, value,
        start: vi.fn((done?: (result: { finished: boolean }) => void) => {
          if (done) {
            timer = setTimeout(() => done({ finished: true }), duration);
          }
        }),
        stop: vi.fn(() => clearTimeout(timer)),
      };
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
const bubbleFinished = vi.fn();

async function measureLane(width = 320) {
  await act(async () => {
    renderer!.root.findByProps({ testID: "channel-gift-effects" }).props.onLayout({ nativeEvent: { layout: { width } } });
  });
}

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
    onBubbleFinished={bubbleFinished}
  />;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
  animations.length = 0;
  bubbleFinished.mockClear();
});

describe("频道滚动气泡", () => {
  async function measure(width = 320, bubbleWidth = 210) {
    await measureLane(width);
    await act(async () => {
      renderer!.root.findByProps({ testID: "channel-gift-bubble" }).props.onLayout({ nativeEvent: { layout: { width: bubbleWidth } } });
    });
  }

  it.each([2200, 8000, -5000])("订单时间偏差 %sms 不跳过入场，也不缩短三秒播放", async (delay) => {
    await act(async () => { renderer = create(<Effects orders={[order("late", Date.now() - delay)]} showBubbles />); });
    expect(animations).toHaveLength(0);
    expect(renderer!.root.findAllByProps({ testID: "channel-gift-bubble" })).toHaveLength(0);
    await measureLane();
    expect(renderer!.root.findByProps({ testID: "channel-gift-bubble" }).props.style.at(-1).opacity).toBe(0);
    await measure();
    expect(animations).toHaveLength(1);
    expect(animations[0].duration).toBe(GIFT_BUBBLE_MS);
    expect(animations[0].value?.setValue).toHaveBeenLastCalledWith(0);
    const style = renderer!.root.findByProps({ testID: "channel-gift-bubble" }).props.style.at(-1);
    expect(style.opacity).toBe(1);
    expect(style.transform[0].translateX.outputRange).toEqual([-210, 320]);
    await act(async () => { await vi.advanceTimersByTimeAsync(GIFT_BUBBLE_MS - 1); });
    expect(bubbleFinished).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(bubbleFinished).toHaveBeenCalledExactlyOnceWith(JSON.stringify(["late", "2"]));
  });

  it("测量延迟不消耗播放时间，续送和面板布局变化不重启动画", async () => {
    const orders = [order("a", 1000)];
    await act(async () => { renderer = create(<Effects orders={orders} showBubbles />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    await measure();
    expect(animations[0].duration).toBe(GIFT_BUBBLE_MS);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    await act(async () => { renderer!.update(<Effects orders={[...orders, order("b", 2000)]} showBubbles panelVisible />); });
    await measure(390, 250);
    expect(animations).toHaveLength(1);
    expect(animations[0].stop).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(bubbleFinished).toHaveBeenCalledOnce();
  });

  it("超过三条时先播前面的气泡，新消息不挤掉正在播放的气泡", async () => {
    const orders = [order("a", 1000), order("b", 4000), order("c", 7000)];
    await act(async () => { renderer = create(<Effects orders={orders} showBubbles />); });
    await measureLane();
    const bubbles = renderer!.root.findAllByProps({ testID: "channel-gift-bubble" });
    expect(bubbles).toHaveLength(3);
    await act(async () => { renderer!.update(<Effects orders={[...orders, order("d", 10000)]} showBubbles />); });
    expect(renderer!.root.findAllByProps({ testID: "channel-gift-bubble" })).toEqual(bubbles);
  });

  it("气泡卸载停止动画，不能将中断回调当作正常播完", async () => {
    await act(async () => { renderer = create(<Effects orders={[order("a", 1000)]} showBubbles />); });
    await measure();
    const animation = animations[0];
    await act(async () => { renderer!.unmount(); });
    renderer = undefined;
    expect(animation.stop).toHaveBeenCalledOnce();
    const done = animation.start.mock.calls[0][0];
    act(() => done({ finished: false }));
    expect(bubbleFinished).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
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
    await measureLane();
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
