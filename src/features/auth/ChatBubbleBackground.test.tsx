import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { Animated, Platform, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useAuthStore } from "../../../packages/auth/src/auth-store";
import { ChatBubbleBackground, ChatBubbleDecoration, ChatBubbleSurface } from "./ChatBubbleBackground";
import { invalidatePropResource, usePropResource } from "@/shared/prop-resource-cache";
import { ListAnimationRow, ListRowAnimationsEnabled, useAnimationRowVisibility, useVerticalAnimationRows } from "@/shared/ui/list-row-animations";
import type { AvatarFrame } from "@/types/avatar";

vi.mock("@esports/auth", async () => import("../../../packages/auth/src/auth-store"));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("rn-newarch-svga-player", () => ({ RNSvgaPlayer: "Svga" }));
vi.mock("@/shared/ui/NineSliceChatBubbleBackground", () => ({ NineSliceChatBubbleBackground: "NineSlice" }));
vi.mock("@/shared/ui/VapPropPlayer", () => ({ VapPropPlayer: "Vap" }));
vi.mock("./chat-bubble-preload", () => ({ getPrefetchedBubbleSvga: vi.fn(), getDecodedBubbleImage: vi.fn(), forgetPrefetchedBubbleSvga: vi.fn(), forgetPrefetchedBubbleImage: vi.fn(), isPrefetchedBubbleImage: vi.fn(() => false) }));
vi.mock("@/shared/prop-resource-cache", () => ({ usePropResource: vi.fn((url?: string) => url), invalidatePropResource: vi.fn(async () => {}) }));
vi.mock("react-native", () => ({ View: "View", Animated: { View: "AnimatedView", Value: class { setValue = vi.fn(); stopAnimation = vi.fn(); }, timing: vi.fn(() => ({ start: vi.fn() })) }, Platform: { OS: "android" }, StyleSheet: { absoluteFill: { position: "absolute" }, create: (styles: unknown) => styles } }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
afterEach(() => { if (renderer) { act(() => renderer?.unmount()); } renderer = undefined; useAuthStore.getState().clearSession(); vi.mocked(usePropResource).mockImplementation((url) => url ?? undefined); vi.mocked(invalidatePropResource).mockClear(); });

it("本地动画读取失败时先回退原地址，成功后才移除失效缓存", async () => {
  const url = "https://example.com/effect.svga";
  vi.mocked(usePropResource).mockImplementation((value) => value === url ? "file:///cached.svga" : value ?? undefined);
  await act(async () => { renderer = create(<ChatBubbleDecoration bubble={{ animationUrl: url, animationType: "SVGA" }} onLoaded={vi.fn()} onLoadError={vi.fn()} />); });
  let player = renderer!.root.find((node) => String(node.type) === "Svga");
  expect(player.props.source).toBe("file:///cached.svga");
  await act(async () => { player.props.onError(); });
  expect(invalidatePropResource).not.toHaveBeenCalled();
  player = renderer!.root.find((node) => String(node.type) === "Svga");
  expect(player.props.source).toBe(url);
  await act(async () => { player.props.onLoaded(); });
  expect(invalidatePropResource).toHaveBeenCalledWith(url);
});

it("iOS 动态气泡使用原生九宫格模式", async () => {
  Object.assign(Platform, { OS: "ios" });
  try {
    await act(async () => { renderer = create(<ChatBubbleDecoration bubble={{ animationUrl: "effect.svga", animationType: "SVGA" }} onLoaded={vi.fn()} onLoadError={vi.fn()} />); });
    const player = renderer!.root.find((node) => String(node.type) === "Svga");
    expect(player.props.align).toBe("nineSlice");
    expect(player.props.style).toEqual({ position: "absolute" });
  } finally {
    Object.assign(Platform, { OS: "android" });
  }
});

it("气泡素材加载成功后主层淡入并淡出封面，重复加载回调不重新播放", async () => {
  vi.mocked(Animated.timing).mockClear();
  await act(async () => { renderer = create(<ChatBubbleDecoration bubble={{ animationUrl: "effect.svga", animationType: "SVGA" }} onLoaded={vi.fn()} onLoadError={vi.fn()} />); });
  const player = renderer!.root.find((node) => String(node.type) === "Svga");
  expect(Animated.timing).not.toHaveBeenCalled();
  await act(async () => { player.props.onLoaded(); player.props.onLoaded(); });
  // 主层淡入（首帧素材加载）与封面淡出（动画就绪）各一次，重复回调不再触发
  expect(Animated.timing).toHaveBeenCalledTimes(2);
  expect(Animated.timing).toHaveBeenCalledWith(expect.anything(), { toValue: 1, duration: 150, useNativeDriver: true });
  expect(Animated.timing).toHaveBeenCalledWith(expect.anything(), { toValue: 0, duration: 150, useNativeDriver: true });
});

it("动态气泡优先播放 SVGA，失败时回退静态素材", async () => {
  const loaded = vi.fn();
  const failed = vi.fn();
  await act(async () => { renderer = create(<ChatBubbleDecoration bubble={{ coverUrl: "cover", animationUrl: "effect.svga", animationType: "SVGA" }} onLoaded={loaded} onLoadError={failed} />); });
  const player = renderer!.root.find((node) => String(node.type) === "Svga");
  expect(player.props.source).toBe("effect.svga");
  expect(player.props.align).toBe("nineSlice");
  expect(player.props.style).toEqual({ position: "absolute" });
  await act(async () => { player.props.onError(); });
  expect(failed).toHaveBeenCalledWith("effect.svga");
  expect(renderer!.root.find((node) => String(node.type) === "NineSlice").props.uri).toBe("cover");
});

it("VAP 气泡播放使用九宫格，原生读取失败时保留已加载的封面", async () => {
  const url = JSON.stringify({ type: "VAP", vapcJsonUrl: "https://example.com/a.json", vapcMp4Url: "https://example.com/a.mp4" });
  const loaded = vi.fn();
  const failed = vi.fn();
  await act(async () => { renderer = create(<ChatBubbleDecoration bubble={{ coverUrl: "cover", animationUrl: url, animationType: "VAP" }} onLoaded={loaded} onLoadError={failed} />); });
  const cover = renderer!.root.find((node) => String(node.type) === "NineSlice");
  const player = renderer!.root.find((node) => String(node.type) === "Vap");
  expect(player.props.mode).toBe("nineSlice");
  expect(player.props.source).toBe(url);
  await act(async () => { cover.props.onLoaded(); player.props.onError(); });
  expect(loaded).toHaveBeenCalledWith(url);
  expect(failed).not.toHaveBeenCalled();
  expect(renderer!.root.find((node) => String(node.type) === "NineSlice").props.uri).toBe("cover");
});

it("动画解码时保留已加载封面，动画失败不会重新显示默认气泡", async () => {
  const loaded = vi.fn();
  const failed = vi.fn();
  await act(async () => { renderer = create(<ChatBubbleDecoration bubble={{ coverUrl: "cover", animationUrl: "effect.svga", animationType: "SVGA" }} onLoaded={loaded} onLoadError={failed} />); });
  const cover = renderer!.root.find((node) => String(node.type) === "NineSlice");
  const player = renderer!.root.find((node) => String(node.type) === "Svga");
  await act(async () => { cover.props.onLoaded(); });
  expect(loaded).toHaveBeenCalledWith("effect.svga");
  await act(async () => { player.props.onError(); });
  expect(failed).not.toHaveBeenCalled();
  expect(renderer!.root.find((node) => String(node.type) === "NineSlice").props.uri).toBe("cover");
});

it("静态气泡优化地址失败时回退原图，仍保留原始资源标识", async () => {
  const uri = "https://oss.yingbowl.com/test/bubble.png";
  const loaded = vi.fn();
  const failed = vi.fn();
  await act(async () => { renderer = create(<ChatBubbleDecoration bubble={{ coverUrl: uri }} onLoaded={loaded} onLoadError={failed} />); });
  let image = renderer!.root.find((node) => String(node.type) === "NineSlice");
  expect(image.props.uri).toContain("resize,s_600");
  await act(async () => { image.props.onLoadError(); });
  image = renderer!.root.find((node) => String(node.type) === "NineSlice");
  expect(image.props.uri).toBe(uri);
  expect(failed).not.toHaveBeenCalled();
  await act(async () => { image.props.onLoaded(); });
  expect(loaded).toHaveBeenCalledWith(uri);
  await act(async () => { image.props.onLoadError(); });
  expect(failed).toHaveBeenCalledWith(uri);
});

it("气泡加载成功后使用配置颜色，失败后恢复默认颜色", async () => {
  await act(async () => { renderer = create(<ChatBubbleSurface userId="2" bubble={{ coverUrl: "cover", fontColor: "#FF1234" }}>{(color) => <>{color ?? "default"}</>}</ChatBubbleSurface>); });
  expect(JSON.stringify(renderer!.toJSON())).toContain("default");
  const decoration = renderer!.root.findByType(ChatBubbleDecoration);
  await act(async () => { decoration.props.onLoaded("cover"); });
  expect(JSON.stringify(renderer!.toJSON())).toContain("#FF1234");
  await act(async () => { decoration.props.onLoadError("cover"); });
  expect(JSON.stringify(renderer!.toJSON())).toContain("default");
});

it("本人使用实时装备的颜色，未配置时使用默认颜色", async () => {
  useAuthStore.getState().setSession({ accessToken: "a", user: { id: "1", chatBubble: { coverUrl: "own", fontColor: "#123456" } } });
  await act(async () => { renderer = create(<ChatBubbleSurface userId="1" bubble={{ coverUrl: "other", fontColor: "#FFFFFF" }}>{(color) => <>{color ?? "default"}</>}</ChatBubbleSurface>); });
  const decoration = renderer!.root.findByType(ChatBubbleDecoration);
  await act(async () => { decoration.props.onLoaded("own"); });
  expect(JSON.stringify(renderer!.toJSON())).toContain("#123456");
  await act(async () => { useAuthStore.setState((state) => ({ user: { ...state.user!, chatBubble: { coverUrl: "own" } } })); });
  expect(JSON.stringify(renderer!.toJSON())).toContain("default");
});

it("本人实时装备优先，其他用户使用其资料，加载失败后回退", async () => {
  useAuthStore.getState().setSession({ accessToken: "a", user: { id: "1", chatBubble: { coverUrl: "own" } } });
  await act(async () => { renderer = create(<ChatBubbleBackground userId="1" bubble={{ coverUrl: "old" }} />); });
  expect(renderer!.root.find((node) => String(node.type) === "NineSlice").props.uri).toBe("own");
  await act(async () => { renderer!.update(<ChatBubbleBackground userId="2" bubble={{ coverUrl: "other" }} />); });
  const image = renderer!.root.find((node) => String(node.type) === "NineSlice");
  expect(image.props.uri).toBe("other");
  await act(async () => { image.props.onLoadError(); });
  expect(renderer!.toJSON()).toBeNull();
  await act(async () => { renderer!.update(<ChatBubbleBackground userId="2" bubble={{ coverUrl: "new" }} />); });
  expect(renderer!.root.find((node) => String(node.type) === "NineSlice").props.uri).toBe("new");
});

it("加载和失败回调携带资源地址，供私聊切换默认背景", async () => {
  const onLoaded = vi.fn();
  const onLoadError = vi.fn();
  await act(async () => { renderer = create(<ChatBubbleBackground userId="2" bubble={{ coverUrl: "other" }} onLoaded={onLoaded} onLoadError={onLoadError} />); });
  const image = renderer!.root.find((node) => String(node.type) === "NineSlice");
  await act(async () => { image.props.onLoaded(); });
  expect(onLoaded).toHaveBeenCalledWith("other");
  await act(async () => { image.props.onLoadError(); });
  expect(onLoadError).toHaveBeenCalledWith("other");
});

const vapAnimationUrl = JSON.stringify({
  type: "VAP",
  vapcJsonUrl: "https://example.com/a.json",
  vapcMp4Url: "https://example.com/a.mp4",
});

it.each([
  ["Svga", { animationUrl: "effect.svga", animationType: "SVGA" }],
  ["Vap", { animationUrl: vapAnimationUrl, animationType: "VAP" }],
])("可见行挂载 %s，移出屏幕恢复封面，重新可见时恢复播放", async (playerType, animation) => {
  let visibility: ReturnType<typeof useAnimationRowVisibility>;
  const loaded = vi.fn();
  const failed = vi.fn();
  const bubble: AvatarFrame = { coverUrl: "cover", ...animation };

  function Row({ scope, active }: { scope: string; active: boolean }) {
    visibility = useAnimationRowVisibility(scope);
    return (
      <ListAnimationRow visibility={visibility} rowKey="message" active={active}>
        <ChatBubbleDecoration bubble={bubble} onLoaded={loaded} onLoadError={failed} />
      </ListAnimationRow>
    );
  }

  const findPlayers = () => renderer!.root.findAll((node) => String(node.type) === playerType);
  const markVisible = () => visibility.updateVisibleRows({
    viewableItems: [{ key: "message", item: {}, index: 0, isViewable: true }],
  });
  await act(async () => { renderer = create(<Row scope="one" active />); });
  const cover = renderer!.root.find((node) => String(node.type) === "NineSlice");
  await act(async () => { cover.props.onLoaded(); });
  expect(findPlayers()).toHaveLength(0);
  await act(async () => { markVisible(); });
  expect(findPlayers()).toHaveLength(1);
  await act(async () => { findPlayers()[0].props.onLoaded(); });
  await act(async () => { visibility.updateVisibleRows({ viewableItems: [] }); });
  expect(findPlayers()).toHaveLength(0);
  expect(renderer!.root.find((node) => String(node.type) === "NineSlice")).toBe(cover);
  expect(failed).not.toHaveBeenCalled();
  await act(async () => { markVisible(); });
  expect(findPlayers()).toHaveLength(1);
  await act(async () => { renderer!.update(<Row scope="one" active={false} />); });
  expect(findPlayers()).toHaveLength(0);
  await act(async () => { renderer!.update(<Row scope="two" active />); });
  expect(findPlayers()).toHaveLength(0);
  expect(invalidatePropResource).not.toHaveBeenCalled();
});

it("没有封面的动画停播后恢复默认气泡文字颜色", async () => {
  function Row({ active }: { active: boolean }) {
    return (
      <ListRowAnimationsEnabled.Provider value={active}>
        <ChatBubbleSurface userId="2" bubble={{ animationUrl: "effect.svga", animationType: "SVGA", fontColor: "#123456" }}>
          {(color) => color ?? "default"}
        </ChatBubbleSurface>
      </ListRowAnimationsEnabled.Provider>
    );
  }
  await act(async () => { renderer = create(<Row active />); });
  await act(async () => { renderer!.root.find((node) => String(node.type) === "Svga").props.onLoaded(); });
  expect(JSON.stringify(renderer!.toJSON())).toContain("#123456");
  await act(async () => { renderer!.update(<Row active={false} />); });
  expect(JSON.stringify(renderer!.toJSON())).toContain("default");
  await act(async () => { renderer!.update(<Row active />); });
  expect(JSON.stringify(renderer!.toJSON())).toContain("default");
  expect(renderer!.root.findAll((node) => String(node.type) === "Svga")).toHaveLength(1);
});

it("麦位使用相对滚动区域的实际布局，滚出的一行停播并启动新可见行", async () => {
  let seats: ReturnType<typeof useVerticalAnimationRows>;
  function SeatGrid() {
    seats = useVerticalAnimationRows("room", 16);
    return ["top", "bottom"].map((key) => (
      <ListAnimationRow key={key} visibility={seats.visibility} rowKey={key} active>
        <ChatBubbleDecoration bubble={{ animationUrl: key, animationType: "SVGA" }} onLoaded={vi.fn()} onLoadError={vi.fn()} />
      </ListAnimationRow>
    ));
  }
  const layout = (y: number, height: number) => ({ nativeEvent: { layout: { x: 0, y, width: 100, height } } }) as LayoutChangeEvent;
  const visiblePlayers = () => renderer!.root.findAll((node) => String(node.type) === "Svga").map((node) => node.props.source);

  await act(async () => { renderer = create(<SeatGrid />); });
  await act(async () => {
    seats.onRowLayout("top", layout(0, 64));
    seats.onRowLayout("bottom", layout(80, 64));
    seats.onLayout(layout(0, 96));
  });
  expect(visiblePlayers()).toEqual(["top"]);
  await act(async () => {
    seats.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 80 }, layoutMeasurement: { width: 100, height: 96 } } } as NativeSyntheticEvent<NativeScrollEvent>);
  });
  expect(visiblePlayers()).toEqual(["bottom"]);
});
