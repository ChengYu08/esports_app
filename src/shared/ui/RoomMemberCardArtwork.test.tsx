import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";

import { getRoomMemberCardFrame, RoomMemberCardArtwork } from "./RoomMemberCardArtwork";

vi.mock("react-native", () => ({ View: "View", StyleSheet: { absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } } }));
vi.mock("expo-image", () => ({ Image: "Cover" }));
vi.mock("rn-newarch-svga-player", () => ({ RNSvgaPlayer: "SVGA" }));
vi.mock("./VapPropPlayer", () => ({ VapPropPlayer: "VAP" }));
vi.mock("@/shared/prop-resource-cache", () => ({
  usePropResource: (uri?: string) => uri,
  invalidatePropResource: async () => undefined,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;

afterEach(() => {
  act(() => renderer?.unmount());
});

it("房间名片按 Figma 尺寸计算外框和装饰留边，保留可用高度限制", () => {
  expect(getRoomMemberCardFrame(375, 700)).toEqual({ width: 375, minHeight: 446, inset: 12, borderRadius: 32 });
  expect(getRoomMemberCardFrame(300, 700)).toEqual({
    width: 300,
    minHeight: 446 * 0.8,
    inset: 12 * 0.8,
    borderRadius: 32 * 0.8,
  });
  expect(getRoomMemberCardFrame(450, 700)).toEqual({
    width: 450,
    minHeight: 446 * 1.2,
    inset: 12 * 1.2,
    borderRadius: 32 * 1.2,
  });
  expect(getRoomMemberCardFrame(320, 350)).toMatchObject({ width: 320, minHeight: 350, inset: 10.24 });
});

it.each([
  ["Cover", { coverUrl: "https://example.com/card.png" }, "contentFit"],
  ["SVGA", { animationUrl: "https://example.com/card.svga", animationType: "SVGA" }, "align"],
  ["VAP", {
    animationUrl: JSON.stringify({
      type: "VAP",
      vapcJsonUrl: "https://example.com/card.json",
      vapcMp4Url: "https://example.com/card.mp4",
    }),
    animationType: "VAP",
  }, "mode"],
] as const)("%s 以 fill 模式绘制到外框的四条边", (playerType, material, fitProperty) => {
  act(() => {
    renderer = create(<RoomMemberCardArtwork material={material} frame={getRoomMemberCardFrame(375, 700)} fallbackColor="#252525" />);
  });
  const player = renderer!.root.findByType(playerType as ElementType);
  expect(player.props[fitProperty]).toBe("fill");
  expect(player.props.style[0]).toMatchObject({ top: 0, right: 0, bottom: 0, left: 0 });
  expect(player.props.style[1]).toBeUndefined();
});

it("加载失败时在内卡恢复底色，装饰留边保持透明", () => {
  act(() => {
    renderer = create(<RoomMemberCardArtwork
      material={{ coverUrl: "https://example.com/card.png" }}
      frame={getRoomMemberCardFrame(375, 700)}
      fallbackColor="#252525"
    />);
  });
  const cover = renderer!.root.findByType("Cover" as ElementType);
  const fallback = () => renderer!.root.findAllByType("View" as ElementType)
    .find((view) => Array.isArray(view.props.style) && view.props.style[1]?.backgroundColor === "#252525");
  act(() => cover.props.onLoad());
  expect(fallback()).toBeUndefined();
  act(() => cover.props.onError());
  expect(fallback()?.props.style[1]).toMatchObject({
    top: 12, right: 12, bottom: 12, left: 12, borderRadius: 32,
  });
});
