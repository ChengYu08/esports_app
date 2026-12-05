import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { useAuthStore } from "../../../packages/auth/src/auth-store";
import { UserAvatar } from "./UserAvatar";
import { SessionUserAvatar } from "./SessionUserAvatar";

vi.mock("@esports/auth", async () => import("../../../packages/auth/src/auth-store"));
vi.mock("react-native", () => ({ View: "View", StyleSheet: { absoluteFill: { position: "absolute" } } }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("rn-newarch-svga-player", () => ({ RNSvgaPlayer: "Svga" }));
vi.mock("@/shared/ui/FadeInImage", () => ({ FadeInImage: "FadeInImage" }));
vi.mock("@/shared/prop-resource-cache", () => ({
  usePropResource: (url?: string) => url,
  invalidatePropResource: vi.fn(async () => {}),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  if (renderer) {
    act(() => renderer?.unmount());
  }
  renderer = undefined;
  useAuthStore.getState().clearSession();
});

it("头像框不改变占位，切换账号后旧头像不显示新账号头像框", async () => {
  useAuthStore.getState().setSession({ accessToken: "a", user: { id: "1", avatarFrame: { coverUrl: "frame-a" } } });
  await act(async () => { renderer = create(<SessionUserAvatar userId="1" source={{ uri: "avatar" }} size={36} />); });
  expect(renderer!.root.findAll((node) => String(node.type) === "Image").map((image) => image.props.source)).toEqual([{ uri: "avatar" }, { uri: "frame-a" }]);
  expect(renderer!.root.findAll((node) => String(node.type) === "View")[0].props.style).toContainEqual({ width: 36, height: 36, overflow: "visible" });
  await act(async () => {
    useAuthStore.getState().setSession({ accessToken: "b", user: { id: "2", avatarFrame: { coverUrl: "frame-b" } } });
  });
  expect(renderer!.root.findAll((node) => String(node.type) === "Image").map((image) => image.props.source)).toEqual([{ uri: "avatar" }]);
  await act(async () => { renderer!.update(<SessionUserAvatar userId="2" source={{ uri: "avatar" }} size={36} />); });
  expect(renderer!.root.findAll((node) => String(node.type) === "Image").map((image) => image.props.source)).toEqual([{ uri: "avatar" }, { uri: "frame-b" }]);
});

it("默认播放头像框动效，播放失败时回退静态封面", async () => {
  useAuthStore.getState().setSession({
    accessToken: "a",
    user: { id: "1", avatarFrame: { coverUrl: "cover", animationUrl: "animation.svga", animationType: "SVGA" } },
  });
  await act(async () => { renderer = create(<SessionUserAvatar userId="1" source={{ uri: "avatar" }} size={36} />); });
  const player = renderer!.root.find((node) => String(node.type) === "Svga");
  expect(player.props.source).toBe("animation.svga");
  expect(player.props.autoPlay).toBe(true);
  expect(player.props.loops).toBe(0);
  await act(async () => { player.props.onError(); });
  expect(renderer!.root.findAll((node) => String(node.type) === "Svga")).toHaveLength(0);
  expect(renderer!.root.findAll((node) => String(node.type) === "Image").map((image) => image.props.source)).toEqual([{ uri: "avatar" }, { uri: "cover" }]);
});

it("底层头像与登录状态无关，可直接展示其他用户的头像框", async () => {
  useAuthStore.getState().clearSession();
  await act(async () => {
    renderer = create(<UserAvatar source={{ uri: "other-avatar" }} size={42} frame={{ coverUrl: "other-frame" }} />);
  });
  const sources = () => renderer!.root.findAll((node) => String(node.type) === "Image").map((image) => image.props.source);
  expect(sources()).toEqual([{ uri: "other-avatar" }, { uri: "other-frame" }]);
  await act(async () => {
    useAuthStore.getState().setSession({ accessToken: "a", user: { id: "1", avatarFrame: { coverUrl: "own-frame" } } });
  });
  expect(sources()).toEqual([{ uri: "other-avatar" }, { uri: "other-frame" }]);
});

it("适配层优先使用显式传入的其他用户头像框", async () => {
  useAuthStore.getState().setSession({ accessToken: "a", user: { id: "1", avatarFrame: { coverUrl: "own-frame" } } });
  await act(async () => {
    renderer = create(<SessionUserAvatar userId="2" source={{ uri: "other-avatar" }} size={42} frame={{ coverUrl: "other-frame" }} />);
  });
  const sources = () => renderer!.root.findAll((node) => String(node.type) === "Image").map((image) => image.props.source);
  expect(sources()).toEqual([{ uri: "other-avatar" }, { uri: "other-frame" }]);
  await act(async () => {
    useAuthStore.getState().setSession({ accessToken: "b", user: { id: "3", avatarFrame: { coverUrl: "new-own-frame" } } });
  });
  expect(sources()).toEqual([{ uri: "other-avatar" }, { uri: "other-frame" }]);
});

it("本人优先显示实时佩戴状态而不是房间成员旧快照", async () => {
  useAuthStore.getState().setSession({ accessToken: "a", user: { id: "1", avatarFrame: { coverUrl: "own-frame" } } });
  await act(async () => {
    renderer = create(<SessionUserAvatar userId="1" source={{ uri: "avatar" }} size={36} frame={{ coverUrl: "old-frame" }} />);
  });
  const sources = () => renderer!.root.findAll((node) => String(node.type) === "Image").map((image) => image.props.source);
  expect(sources()).toEqual([{ uri: "avatar" }, { uri: "own-frame" }]);
  await act(async () => { useAuthStore.setState((state) => ({ user: { ...state.user!, avatarFrame: null } })); });
  expect(sources()).toEqual([{ uri: "avatar" }]);
});
