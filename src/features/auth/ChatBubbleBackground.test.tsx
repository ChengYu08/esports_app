import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { useAuthStore } from "../../../packages/auth/src/auth-store";
import { ChatBubbleBackground, ChatBubbleDecoration } from "./ChatBubbleBackground";

vi.mock("@esports/auth", async () => import("../../../packages/auth/src/auth-store"));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("rn-newarch-svga-player", () => ({ RNSvgaPlayer: "Svga" }));
vi.mock("@/shared/ui/NineSliceChatBubbleBackground", () => ({ NineSliceChatBubbleBackground: "NineSlice" }));
vi.mock("react-native", () => ({ View: "View", StyleSheet: { absoluteFill: { position: "absolute" }, create: (styles: unknown) => styles } }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
afterEach(() => { if (renderer) { act(() => renderer?.unmount()); } renderer = undefined; useAuthStore.getState().clearSession(); });

it("动态气泡优先播放 SVGA，失败时回退静态素材", async () => {
  const loaded = vi.fn();
  const failed = vi.fn();
  await act(async () => { renderer = create(<ChatBubbleDecoration bubble={{ coverUrl: "cover", animationUrl: "effect.svga", animationType: "SVGA" }} onLoaded={loaded} onLoadError={failed} />); });
  const player = renderer!.root.find((node) => String(node.type) === "Svga");
  expect(player.props.source).toBe("effect.svga");
  await act(async () => {
    renderer!.root.find((node) => String(node.type) === "View").props.onLayout({ nativeEvent: { layout: { width: 240, height: 60 } } });
    renderer!.root.find((node) => String(node.type) === "Image").props.onLoad({ source: { width: 100, height: 100 } });
  });
  expect(player.props.style[1].transform).toEqual([{ scaleX: 4 }, { scaleY: 1 }]);
  await act(async () => { player.props.onError(); });
  expect(failed).toHaveBeenCalledWith("effect.svga");
  expect(renderer!.root.find((node) => String(node.type) === "NineSlice").props.uri).toBe("cover");
});

it("本人实时装备优先，其他用户使用其资料，加载失败后回退", async () => {
  useAuthStore.getState().setSession({ accessToken: "a", user: { id: "1", chatBubble: { coverUrl: "own" } } });
  await act(async () => { renderer = create(<ChatBubbleBackground userId="1" bubble={{ coverUrl: "old" }} />); });
  expect(renderer!.root.find((node) => String(node.type) === "Image").props.source.uri).toBe("own");
  await act(async () => { renderer!.update(<ChatBubbleBackground userId="2" bubble={{ coverUrl: "other" }} />); });
  const image = renderer!.root.find((node) => String(node.type) === "Image");
  expect(image.props.source.uri).toBe("other");
  await act(async () => { image.props.onError(); });
  expect(renderer!.toJSON()).toBeNull();
  await act(async () => { renderer!.update(<ChatBubbleBackground userId="2" bubble={{ coverUrl: "new" }} />); });
  expect(renderer!.root.find((node) => String(node.type) === "Image").props.source.uri).toBe("new");
});

it("加载和失败回调携带资源地址，供私聊切换默认背景", async () => {
  const onLoaded = vi.fn();
  const onLoadError = vi.fn();
  await act(async () => { renderer = create(<ChatBubbleBackground userId="2" bubble={{ coverUrl: "other" }} onLoaded={onLoaded} onLoadError={onLoadError} />); });
  const image = renderer!.root.find((node) => String(node.type) === "Image");
  await act(async () => { image.props.onLoad(); });
  expect(onLoaded).toHaveBeenCalledWith("other");
  await act(async () => { image.props.onError(); });
  expect(onLoadError).toHaveBeenCalledWith("other");
});
