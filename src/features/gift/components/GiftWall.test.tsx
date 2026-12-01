import { createRequire } from "node:module";
import type { ElementType, ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { fetchGiftWall } from "../gift.api";

type Wall = Awaited<ReturnType<typeof fetchGiftWall>>;
const query = vi.hoisted(() => ({ data: undefined as Wall | undefined, isError: false, refetch: vi.fn() }));
vi.mock("@esports/auth", () => ({ useAuthStore: (select: (state: { accessToken: string }) => unknown) => select({ accessToken: "token" }) }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => queryKey.includes("detail") ? {} : query,
  useInfiniteQuery: () => ({}),
}));
vi.mock("../gift.api", () => ({ fetchGiftWall: vi.fn(), fetchGiftWallDetail: vi.fn(), fetchGiftReceipts: vi.fn(), nextGiftPage: vi.fn() }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("@fluentui/react-native-icons", () => ({ Gift24Regular: "GiftIcon", ChevronRight16Regular: "RightIcon", Dismiss24Regular: "CloseIcon" }));
vi.mock("react-native-svg/filter-image", () => ({ FilterImage: "FilterImage" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock("@/shared/ui/BottomSheet", () => ({ BottomSheet: ({ visible, children }: { visible: boolean; children: ReactNode }) => visible ? children : null }));
vi.mock("react-native", () => ({
  FlatList: "FlatList", Modal: "Modal", Pressable: "Pressable", Text: "Text", View: "View",
  StyleSheet: { create: <T,>(styles: T) => styles, absoluteFill: {}, hairlineWidth: 1 },
  useWindowDimensions: () => ({ height: 812 }),
}));

const requireAsset = createRequire(import.meta.url);
requireAsset.extensions[".png"] = (module) => { module.exports = 1; };
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const { GiftWallEntry } = await import("./GiftWallEntry");
const { ProfileGiftWall } = await import("./ProfileGiftWall");
const ImageHost = "Image" as ElementType;
const TextHost = "Text" as ElementType;
const PressableHost = "Pressable" as ElementType;
const onPress = vi.fn();
const first = { giftId: "1", name: "星光之约", price: 99, iconUrl: "https://example.test/first.png" };
const second = { giftId: "2", name: "缤纷小红花", price: 9999, iconUrl: "https://example.test/second.png" };
let renderer: ReactTestRenderer | undefined;

function wallItem(gift: Wall["gifts"][number]["gift"], lit: boolean, quantity: number): Wall["gifts"][number] {
  return { gift, lit, quantity, firstLitAt: undefined };
}

beforeEach(() => {
  vi.clearAllMocks();
  query.isError = false;
  query.data = { gifts: [], litGiftCount: 0, totalGiftCount: 0, selfView: false };
});

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
});

it("入口展示礼物墙已点亮分组中的第一件礼物，保留接口顺序", async () => {
  query.data!.gifts = [
    wallItem(second, false, 0),
    wallItem(first, true, 5),
    wallItem({ ...second, giftId: "3" }, true, 2),
  ];
  await act(async () => { renderer = create(<GiftWallEntry userId="71" active onPress={onPress} />); });
  expect(renderer!.root.findByType(ImageHost).props.source).toEqual({ uri: first.iconUrl });
  expect(renderer!.root.findAllByType(TextHost).map((node) => node.props.children)).toContain("点亮 2/3");
  await act(async () => { renderer!.root.findByType(PressableHost).props.onPress(); });
  expect(onPress).toHaveBeenCalledOnce();
});

it("全部未点亮时入口展示第一件礼物，数据刷新后更新图片", async () => {
  query.data!.gifts = [wallItem(first, false, 0), wallItem(second, false, 0)];
  await act(async () => { renderer = create(<GiftWallEntry userId="71" active onPress={onPress} />); });
  expect(renderer!.root.findByType(ImageHost).props.source).toEqual({ uri: first.iconUrl });
  query.data = { ...query.data!, gifts: [wallItem(first, false, 0), wallItem(second, true, 1)] };
  await act(async () => { renderer!.update(<GiftWallEntry userId="71" active onPress={onPress} />); });
  expect(renderer!.root.findByType(ImageHost).props.source).toEqual({ uri: second.iconUrl });
});

it.each(["加载中", "空礼物墙", "首礼物缺图", "加载失败"])("入口在%s时使用通用礼物图标", async (state) => {
  if (state === "加载中" || state === "加载失败") {
    query.data = undefined;
    query.isError = state === "加载失败";
  } else if (state === "首礼物缺图") {
    query.data!.gifts = [wallItem({ ...first, iconUrl: undefined }, true, 1)];
  }
  await act(async () => { renderer = create(<GiftWallEntry userId="71" active onPress={onPress} />); });
  expect(renderer!.root.findAllByType(ImageHost)).toHaveLength(0);
  expect(renderer!.root.findAllByType("GiftIcon" as ElementType)).toHaveLength(1);
  if (state === "加载失败") {
    await act(async () => { renderer!.root.findByType(PressableHost).props.onPress(); });
    expect(query.refetch).toHaveBeenCalledOnce();
    expect(onPress).not.toHaveBeenCalled();
  }
});

it("礼物卡按设计显示单价和钻石，已点亮卡同时保留收到数量", async () => {
  query.data!.gifts = [wallItem(first, true, 5), wallItem(second, false, 0)];
  await act(async () => { renderer = create(<ProfileGiftWall userId="71" isMine={false} />); });
  const values = renderer!.root.findAllByType(TextHost).map((node) => node.props.children);
  expect(values).toContain(99);
  expect(values).toContain(9999);
  expect(values).toContainEqual(["×", 5]);
  expect(values).not.toContainEqual(["×", 0]);
  expect(renderer!.root.findAllByType(ImageHost).filter((node) => node.props.source === 1)).toHaveLength(2);
  expect(renderer!.root.findByType("FilterImage" as ElementType).props.source).toEqual({ uri: second.iconUrl });
});

it("礼物详情继续显示每份单价，不能使用累计收到价值代替", async () => {
  query.data!.gifts = [wallItem(first, true, 5)];
  await act(async () => { renderer = create(<ProfileGiftWall userId="71" isMine={false} />); });
  const card = renderer!.root.findAllByType(PressableHost).find((node) => node.props.accessibilityLabel === "星光之约，已收到5份")!;
  await act(async () => { card.props.onPress(); });
  const values = renderer!.root.findByType("Modal" as ElementType).findAllByType(TextHost).map((node) => node.props.children);
  expect(values).toContain(99);
  expect(values).toContain("/ 份");
  expect(values).not.toContain(495);
});
