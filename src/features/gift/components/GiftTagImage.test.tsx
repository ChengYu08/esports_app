import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("react-native", () => ({ StyleSheet: { create: <T,>(styles: T) => styles } }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const { GiftTagImage } = await import("./GiftTagImage");
const ImageHost = "Image" as ElementType;
let renderer: ReactTestRenderer | undefined;

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
});

function image() {
  return renderer!.root.findByType(ImageHost);
}

function imageStyle() {
  return Object.assign({}, ...image().props.style);
}

it.each([[52, 26, 26], [156, 26, 78], [13, 26, 6.5]])(
  "标签图片 %s×%s 保持高度13，宽度按比例显示为%s", async (width, height, expectedWidth) => {
    await act(async () => { renderer = create(<GiftTagImage uri="https://example.test/tag.png" />); });
    expect(imageStyle()).toMatchObject({ height: 13, opacity: 0 });
    await act(async () => { image().props.onLoad({ source: { width, height } }); });
    expect(imageStyle()).toMatchObject({ height: 13, width: expectedWidth, opacity: 1, right: 3, top: 3 });
    expect(image().props.contentFit).toBe("contain");
  },
);

it("图片尺寸无效时不显示失真的标签，取得有效尺寸后再显示", async () => {
  await act(async () => { renderer = create(<GiftTagImage uri="https://example.test/tag.png" />); });
  for (const [width, height] of [[0, 0], [52, 0], [-52, 26], [Infinity, 26], [52, NaN]]) {
    await act(async () => { image().props.onLoad({ source: { width, height } }); });
    expect(imageStyle()).toMatchObject({ height: 13, opacity: 0 });
    expect(Number.isFinite(imageStyle().width)).toBe(true);
  }
  await act(async () => { image().props.onLoad({ source: { width: 104, height: 26 } }); });
  expect(imageStyle()).toMatchObject({ width: 52, height: 13, opacity: 1 });
});

it("替换标签后重算宽度，旧图片迟到的加载事件不能覆盖新图片", async () => {
  await act(async () => { renderer = create(<GiftTagImage uri="https://example.test/old.png" />); });
  const oldLoad = image().props.onLoad;
  await act(async () => { oldLoad({ source: { width: 156, height: 26 } }); });
  await act(async () => { renderer!.update(<GiftTagImage uri="https://example.test/new.png" />); });
  expect(image().props.source).toEqual({ uri: "https://example.test/new.png" });
  expect(imageStyle()).toMatchObject({ height: 13, opacity: 0 });
  await act(async () => { image().props.onLoad({ source: { width: 52, height: 26 } }); });
  await act(async () => { oldLoad({ source: { width: 156, height: 26 } }); });
  expect(imageStyle()).toMatchObject({ width: 26, height: 13, opacity: 1 });
});
