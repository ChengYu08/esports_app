import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";

import { GiftAnimation, StaticGiftEffect } from "./GiftAnimation";

vi.mock("@fluentui/react-native-icons", () => ({ GiftRegular: "Icon" }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("./SvgaGiftAnimation", () => ({ SvgaGiftAnimation: "Svga" }));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable", Platform: { OS: "ios" },
  StyleSheet: { create: <T,>(styles: T) => styles, absoluteFill: {} },
  Animated: {
    View: "AnimatedView", Value: class { interpolate() {} },
    timing: () => ({ start() {}, stop() {} }),
  },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer;
afterEach(async () => { await act(async () => renderer?.unmount()); vi.unstubAllGlobals(); });
const Svga = "Svga" as ElementType;
const gift = { id: "first", mobileAnimationUrl: "https://example.test/gift.svga" };

it.each([
  { scene: "private-chat", size: "LARGE" },
  { scene: "private-chat", size: "MEDIUM" },
  { scene: "private-chat", size: "SMALL" },
  { scene: "voice-room", size: "LARGE" },
  { scene: "voice-room", size: "MEDIUM" },
  { scene: "voice-room", size: "SMALL" },
  { scene: "channel-room", size: "LARGE" },
  { scene: "channel-room", size: "MEDIUM" },
  { scene: "channel-room", size: "SMALL" },
] as const)("$scene 的 $size 等比放大铺满指定占比区域", async ({ scene, size }) => {
  await act(async () => { renderer = create(<GiftAnimation scene={scene} gift={{ ...gift, animationSize: size }} onFinished={vi.fn()} />); });
  expect(renderer.root.findByType(Svga).props.fillViewport).toBe(true);
  expect(renderer.root.findByType(Svga).props.edgeFadePercent).toBe(size === "LARGE" ? 5 : 25);
  expect(renderer.root.findByType(Svga).props.horizontalEdgeFadePercent).toBe(size === "LARGE" ? 0 : 25);
  expect(renderer.root.findByType(Svga).props.contentScale).toBe(size === "LARGE" ? 1.1 : 1);
  const stage = Object.assign({}, ...renderer.root.findAllByType("View" as ElementType)[0].props.style);
  expect(stage.alignItems).toBe("center");
  expect(stage.justifyContent).toBe(scene === "voice-room" ? "center" : "flex-start");
  const viewport = Object.assign({}, ...renderer.root.findAllByType("View" as ElementType)[1].props.style);
  const percent = { LARGE: "100%", MEDIUM: "75%", SMALL: "45%" }[size];
  expect(viewport).toMatchObject({ width: percent, height: percent });
  expect(viewport.maxWidth).toBeUndefined();
  expect(viewport.maxHeight).toBeUndefined();
});

it.each([
  { size: "LARGE", width: 375, height: 636 },
  { size: "MEDIUM", width: 281.25, height: 477 },
  { size: "SMALL", width: 168.75, height: 286.2 },
] as const)("频道房 $size 保持 $width×$height 区域，顶部对齐并水平居中", async ({ size, width, height }) => {
  await act(async () => { renderer = create(<GiftAnimation scene="channel-room" gift={{ ...gift, animationSize: size }} onFinished={vi.fn()} />); });
  const views = renderer.root.findAllByType("View" as ElementType);
  expect(Object.assign({}, ...views[0].props.style)).toMatchObject({ alignItems: "center", justifyContent: "flex-start", overflow: "hidden" });
  const viewport = Object.assign({}, ...views[1].props.style);
  expect(parseFloat(viewport.width) * 375 / 100).toBeCloseTo(width, 5);
  expect(parseFloat(viewport.height) * 636 / 100).toBeCloseTo(height, 5);
  expect(viewport.maxWidth).toBeUndefined();
  expect(viewport.maxHeight).toBeUndefined();
  expect(renderer.root.findByType(Svga).props.fillViewport).toBe(true);
});

it("频道房切换礼物规格只调整画布，复用当前播放器与播放批次", async () => {
  const props = { scene: "channel-room" as const, playbackId: "channel-order:0", onFinished: vi.fn() };
  await act(async () => { renderer = create(<GiftAnimation {...props} gift={{ ...gift, animationSize: "LARGE" }} />); });
  const player = renderer.root.findByType(Svga);
  expect(player.props.fillViewport).toBe(true);
  expect(player.props.edgeFadePercent).toBe(5);
  expect(player.props.horizontalEdgeFadePercent).toBe(0);
  expect(player.props.contentScale).toBe(1.1);
  await act(async () => { renderer.update(<GiftAnimation {...props} gift={{ ...gift, animationSize: "SMALL" }} />); });
  expect(renderer.root.findByType(Svga)).toBe(player);
  expect(player.props.playbackId).toBe("channel-order:0");
  expect(player.props.fillViewport).toBe(true);
  expect(player.props.edgeFadePercent).toBe(25);
  expect(player.props.horizontalEdgeFadePercent).toBe(25);
  expect(player.props.contentScale).toBe(1);
  expect(props.onFinished).not.toHaveBeenCalled();
});

it.each([
  { size: "SMALL", width: 168.75, height: 286.2 },
  { size: "MEDIUM", width: 281.25, height: 477 },
  { size: "LARGE", width: 375, height: 636 },
] as const)("私聊 $size 按比例展示 $width×$height 区域，顶部对齐且等比适配素材", async ({ size, width, height }) => {
  await act(async () => { renderer = create(<GiftAnimation gift={{ ...gift, animationSize: size }} onFinished={vi.fn()} />); });
  const views = renderer.root.findAllByType("View" as ElementType);
  expect(Object.assign({}, ...views[0].props.style)).toMatchObject({ alignItems: "center", justifyContent: "flex-start", overflow: "hidden" });
  const viewport = Object.assign({}, ...views[1].props.style);
  expect(parseFloat(viewport.width) * 375 / 100).toBeCloseTo(width, 5);
  expect(parseFloat(viewport.height) * 636 / 100).toBeCloseTo(height, 5);
  expect(viewport.maxWidth).toBeUndefined();
  expect(viewport.maxHeight).toBeUndefined();
  expect(renderer.root.findByType(Svga).props.fillViewport).toBe(true);
});

it.each([true, false])("开发模式 %s 时均不显示调试边框，预热不触发赠送或播放", async (development) => {
  vi.stubGlobal("__DEV__", development);
  const finished = vi.fn();
  await act(async () => { renderer = create(<GiftAnimation gift={{ ...gift, animationSize: "LARGE" }} active={false} onFinished={finished} />); });
  const labels = renderer.root.findAllByProps({ testID: "gift-debug-label" });
  expect(labels).toHaveLength(0);
  expect(renderer.root.findAllByProps({ testID: "gift-debug-stage-border" })).toHaveLength(0);
  expect(renderer.root.findAllByProps({ testID: "gift-debug-viewport-border" })).toHaveLength(0);
  expect(renderer.root.findByType(Svga).props.active).toBe(false);
  expect(finished).not.toHaveBeenCalled();
});

it("同地址的私聊新订单复用播放器，避免每次重新解析大素材", async () => {
  await act(async () => { renderer = create(<GiftAnimation gift={gift} onFinished={vi.fn()} />); });
  const player = renderer.root.findByType(Svga);
  await act(async () => { renderer.update(<GiftAnimation gift={{ ...gift, id: "second" }} onFinished={vi.fn()} />); });
  expect(renderer.root.findByType(Svga)).toBe(player);
  expect(player.props.playbackId).toBe("second");
});

it.each(["private-chat", "channel-room", "voice-room"] as const)("%s 无动效资源直接完成，不浮现图标也不提供跳过按钮", async (scene) => {
  const finished = vi.fn();
  const started = vi.fn();
  const props = { gift: { id: "static", iconUrl: "gift.png" }, scene, onStarted: started, onFinished: finished };
  await act(async () => { renderer = create(<GiftAnimation {...props} />); });
  expect(renderer.toJSON()).toBeNull();
  expect(finished).toHaveBeenCalledOnce();
  expect(started).not.toHaveBeenCalled();
  await act(async () => { renderer.update(<GiftAnimation {...props} onFinished={() => finished()} />); });
  expect(finished).toHaveBeenCalledOnce();
});

it("配置动效时没有跳过入口，只在播放器结束后推进队列", async () => {
  const finished = vi.fn();
  await act(async () => { renderer = create(<GiftAnimation gift={gift} onFinished={finished} />); });
  expect(renderer.root.findAllByType("Pressable" as ElementType)).toHaveLength(0);
  expect(finished).not.toHaveBeenCalled();
  await act(async () => { renderer.root.findByType(Svga).props.onFinished(); });
  expect(finished).toHaveBeenCalledOnce();
});

it("私聊预热只准备不播放，赠送同素材直接复用已准备的播放器", async () => {
  const finished = vi.fn();
  await act(async () => { renderer = create(<GiftAnimation gift={{ ...gift, id: "prepare:first" }} active={false} onFinished={finished} />); });
  const player = renderer.root.findByType(Svga);
  expect(player.props.active).toBe(false);
  expect(renderer.root.findAllByType(StaticGiftEffect)).toHaveLength(0);
  expect(finished).not.toHaveBeenCalled();
  await act(async () => { renderer.update(<GiftAnimation gift={gift} active playbackId="order:1" onFinished={finished} />); });
  expect(renderer.root.findByType(Svga)).toBe(player);
  expect(player.props.active).toBe(true);
  expect(player.props.playbackId).toBe("order:1");
});

it("本轮失败播放静态降级，下一轮仍可重试同一素材", async () => {
  await act(async () => { renderer = create(<GiftAnimation gift={gift} playbackId="round-1" onFinished={vi.fn()} />); });
  const player = renderer.root.findByType(Svga);
  await act(async () => player.props.onUnavailable());
  expect(player.props.active).toBe(false);
  expect(renderer.root.findAllByType(StaticGiftEffect)).toHaveLength(1);
  await act(async () => { renderer.update(<GiftAnimation gift={gift} playbackId="round-2" onFinished={vi.fn()} />); });
  expect(renderer.root.findByType(Svga)).toBe(player);
  expect(player.props.active).toBe(true);
  expect(renderer.root.findAllByType(StaticGiftEffect)).toHaveLength(0);
});
