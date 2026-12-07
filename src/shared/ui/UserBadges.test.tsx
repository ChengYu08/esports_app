import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { View } from "react-native";
import { afterEach, expect, it, vi } from "vitest";

import { useAuthStore } from "../../../packages/auth/src/auth-store";
import { UserBadges } from "./UserBadges";
import { SessionUserBadges } from "@/features/auth/SessionUserBadges";

vi.mock("@esports/auth", async () => import("../../../packages/auth/src/auth-store"));
vi.mock("react-native", () => ({ View: "View", StyleSheet: { absoluteFill: { position: "absolute" }, create: (styles: unknown) => styles } }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("rn-newarch-svga-player", () => ({ RNSvgaPlayer: "Svga" }));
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

it("按接口顺序展示最多四枚，并按原图比例调整宽度", async () => {
  await act(async () => {
    renderer = create(<UserBadges badges={["a", "b", "c", "d", "e"].map((id) => ({ propId: id, coverUrl: id }))} />);
  });
  const images = renderer!.root.findAll((node) => String(node.type) === "Image");
  expect(images.map((image) => image.props.source.uri)).toEqual(["a", "b", "c", "d"]);
  await act(async () => { images[0].props.onLoad({ source: { width: 74, height: 28 } }); });
  expect(images[0].props.style).toEqual({ width: 37, height: 14 });
});

it("同一张静态徽章重复报告图片尺寸时保持首次测得的宽度", async () => {
  await act(async () => {
    renderer = create(<UserBadges badges={[{ coverUrl: "cover" }]} />);
  });
  const badge = renderer!.root.find((node) => String(node.type) === "Image");
  const load = badge.props.onLoad;
  await act(async () => {
    load({ source: { width: 74, height: 28 } });
    load({ source: { width: 35, height: 14 } });
  });
  expect(badge.props.style).toEqual({ width: 37, height: 14 });
  expect(badge.props.onLoad).toBeUndefined();
});

it("动态徽章固定高度并根据封面比例确定宽度", async () => {
  await act(async () => { renderer = create(<UserBadges badges={[{ propId: "1", coverUrl: "cover", animationUrl: "badge.svga", animationType: "SVGA" }]} height={14} />); });
  const cover = renderer!.root.find((node) => String(node.type) === "Image");
  await act(async () => { cover.props.onLoad({ source: { width: 80, height: 20 } }); });
  const player = renderer!.root.find((node) => String(node.type) === "Svga");
  expect(player.props.source).toBe("badge.svga");
  expect(player.parent?.props.style).toEqual({ width: 56, height: 14 });
});

it("背包预览保持方形并在素材失败时展示兜底", async () => {
  await act(async () => { renderer = create(<UserBadges badges={[{ coverUrl: "cover", animationUrl: "badge.svga", animationType: "SVGA" }]} height={72} square fallback={<View testID="fallback" />} />); });
  const cover = renderer!.root.find((node) => String(node.type) === "Image");
  const player = renderer!.root.find((node) => String(node.type) === "Svga");
  expect(player.parent?.props.style).toEqual({ width: 72, height: 72 });
  await act(async () => { player.props.onError(); cover.props.onError(); });
  expect(renderer!.root.findAllByProps({ testID: "fallback" })).toHaveLength(1);
});

it("数据变化后不保留上一枚徽章的尺寸或失败状态", async () => {
  await act(async () => { renderer = create(<UserBadges badges={[{ propId: "1", coverUrl: "a" }]} />); });
  await act(async () => { renderer!.root.find((node) => String(node.type) === "Image").props.onError(); });
  expect(renderer!.root.findAll((node) => String(node.type) === "Image")).toHaveLength(0);
  await act(async () => { renderer!.update(<UserBadges badges={[{ propId: "1", coverUrl: "b" }]} />); });
  expect(renderer!.root.find((node) => String(node.type) === "Image").props.source.uri).toBe("b");
  await act(async () => { renderer!.update(<UserBadges badges={[]} />); });
  expect(renderer!.toJSON()).toBeNull();
});

it("同一会话缺失徽章字段时保留，切换账号时不会沿用", () => {
  const store = useAuthStore.getState();
  store.setSession({ accessToken: "a", user: { id: "1", badges: [{ coverUrl: "a" }] } });
  store.setSession({ accessToken: "a", user: { id: "1" } });
  expect(useAuthStore.getState().user?.badges).toEqual([{ coverUrl: "a" }]);
  store.setSession({ accessToken: "b", user: { id: "2" } });
  expect(useAuthStore.getState().user?.badges).toBeUndefined();
});

it("本人徽章只显示在匹配用户的位置，切换和退出后立即清理", async () => {
  useAuthStore.getState().setSession({ accessToken: "a", user: { id: "1", badges: [{ coverUrl: "a" }] } });
  await act(async () => { renderer = create(<SessionUserBadges userId="1" />); });
  expect(renderer!.root.find((node) => String(node.type) === "Image").props.source.uri).toBe("a");
  await act(async () => { renderer!.update(<SessionUserBadges userId="2" />); });
  expect(renderer!.toJSON()).toBeNull();
  await act(async () => { useAuthStore.getState().setSession({ accessToken: "b", user: { id: "2", badges: [{ coverUrl: "b" }] } }); });
  expect(renderer!.root.find((node) => String(node.type) === "Image").props.source.uri).toBe("b");
  await act(async () => { useAuthStore.getState().clearSession(); });
  expect(renderer!.toJSON()).toBeNull();
});

it("其他用户使用接口返回的徽章，更新和清除立即反映", async () => {
  useAuthStore.getState().setSession({ accessToken: "a", user: { id: "1", badges: [{ coverUrl: "mine" }] } });
  await act(async () => { renderer = create(<SessionUserBadges userId="2" badges={[{ coverUrl: "other" }]} />); });
  expect(renderer!.root.find((node) => String(node.type) === "Image").props.source.uri).toBe("other");
  await act(async () => { renderer!.update(<SessionUserBadges userId="2" badges={[{ coverUrl: "updated" }]} />); });
  expect(renderer!.root.find((node) => String(node.type) === "Image").props.source.uri).toBe("updated");
  await act(async () => { renderer!.update(<SessionUserBadges userId="2" badges={[]} />); });
  expect(renderer!.toJSON()).toBeNull();
  await act(async () => { renderer!.update(<SessionUserBadges userId="1" badges={[{ coverUrl: "stale" }]} />); });
  expect(renderer!.root.find((node) => String(node.type) === "Image").props.source.uri).toBe("mine");
});
