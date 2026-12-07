import { createRequire } from "node:module";
import type { ComponentProps, ElementType } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  windowWidth: 375,
  auth: { accessToken: "token", user: { id: "52" } },
  fetchWall: vi.fn(),
  fetchProfile: vi.fn(),
  fetchGame: vi.fn(),
  push: vi.fn(),
  close: vi.fn(),
}));

vi.mock("@esports/auth", () => ({ useAuthStore: (select: (state: typeof mocks.auth) => unknown) => select(mocks.auth) }));
vi.mock("@/features/gift/gift.api", () => ({ fetchGiftWall: mocks.fetchWall }));
vi.mock("@/features/mine/api/profile.api", () => ({ fetchProfileDetail: mocks.fetchProfile, fetchProfileGameDetail: mocks.fetchGame }));
vi.mock("@/features/mine/api/user-follow.api", () => ({ fetchUserFollowState: async () => ({ followed: false }), followUser: vi.fn(), unfollowUser: vi.fn() }));
vi.mock("@/features/mine/room-companion-order-flow", () => ({ RoomCompanionOrderFlow: "OrderFlow" }));
vi.mock("../api/channel.api", () => ({ channelRoomApi: {} }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: "AppPrompt" }));
vi.mock("@/features/home/api/home.api", () => ({ fetchClubDetail: async () => ({}) }));
vi.mock("@/features/auth/UserNickname", () => ({ UserNickname: "Text" }));
vi.mock("@/features/auth/SessionUserBadges", () => ({ SessionUserBadges: "Badges" }));
vi.mock("@/shared/ui/SessionUserAvatar", () => ({ SessionUserAvatar: "Avatar" }));
vi.mock("@/features/auth/use-card-theme", () => ({ useCardDarkTheme: () => true }));
vi.mock("@/shared/ui/PropMaterialBackground", () => ({ PropMaterialBackground: "PropMaterialBackground" }));
vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));
vi.mock("expo-blur", () => ({ BlurView: "Blur" }));
vi.mock("expo-router", () => ({ router: { push: mocks.push } }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("react-native-svg", () => ({ default: "Svg", Circle: "Circle", Path: "Path" }));
vi.mock("@fluentui/react-native-icons", () => ({
  ChevronLeft16Regular: "LeftIcon", ChevronRight16Regular: "RightIcon", Gift24Regular: "GiftIcon",
  Chat20Regular: "ChatIcon", Heart24Regular: "HeartIcon", Heart24Filled: "FilledHeartIcon",
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 44, bottom: 34 }) }));
vi.mock("react-native-root-siblings", () => ({ RootSiblingParent: "RootSiblingParent" }));
vi.mock("react-native", () => ({
  ActivityIndicator: "ActivityIndicator", Modal: "Modal", Pressable: "Pressable", ScrollView: "ScrollView", Text: "Text", View: "View",
  Platform: { OS: "ios", select: ({ ios }: { ios: unknown }) => ios },
  useWindowDimensions: () => ({ width: mocks.windowWidth, height: 812 }),
  BackHandler: { addEventListener: () => ({ remove: vi.fn() }) },
  StyleSheet: { create: <T,>(styles: T) => styles, absoluteFill: {}, hairlineWidth: 0.5 },
  Easing: { out: vi.fn(), cubic: vi.fn() },
  Animated: { View: "AnimatedView", Value: class { setValue() {} interpolate() { return 0; } }, timing: () => ({ start: vi.fn() }) },
}));

const requireAsset = createRequire(import.meta.url);
requireAsset.extensions[".png"] = (module) => { module.exports = 1; };
requireAsset.extensions[".ttf"] = (module) => { module.exports = 1; };
vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 0));
vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const { MemberProfileCard } = await import("./MemberProfileCard");
type CardProps = ComponentProps<typeof MemberProfileCard>;
const PressableHost = "Pressable" as ElementType;
const TextHost = "Text" as ElementType;
const member = { userId: "71", nickname: "小菲" };
const gift = { giftId: "rose", name: "红花", price: 1 };
const wall = { litGiftCount: 2, totalGiftCount: 2, selfView: false, gifts: [
  { gift, lit: true, quantity: 6 },
  { gift: { ...gift, giftId: "history", name: "已下架礼物" }, lit: true, quantity: 1 },
  { gift: { ...gift, giftId: "unlit" }, lit: false, quantity: 0 },
] };
let client: QueryClient;
let renderer: ReactTestRenderer | undefined;

function textValues() {
  return renderer!.root.findAllByType(TextHost).map((node) => node.props.children);
}

function button(label: string) {
  return renderer!.root.findAllByType(PressableHost).find((node) => node.props.accessibilityLabel === label);
}

function cardStyles() {
  return Object.assign({}, ...renderer!.root.findByType("AnimatedView" as ElementType).props.style.filter(Boolean));
}

async function render(props: Partial<CardProps> = {}) {
  await act(async () => {
    const tree = <QueryClientProvider client={client}><MemberProfileCard member={member} clubId="club-1" onClose={mocks.close} onSendGift={vi.fn()} {...props} /></QueryClientProvider>;
    if (renderer) {
      renderer.update(tree);
    } else {
      renderer = create(tree);
    }
  });
}

async function settle(check: () => void) {
  await vi.waitFor(async () => {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    check();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.windowWidth = 375;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 30_000 } } });
  mocks.auth.accessToken = "token";
  mocks.fetchWall.mockReset().mockResolvedValue(wall);
  mocks.fetchProfile.mockReset().mockResolvedValue({ userId: 71, nickname: "小菲", signature: "这是签名", games: [], clubId: "club-1" });
  mocks.fetchGame.mockReset().mockResolvedValue({ skillCards: [] });
});

afterEach(async () => {
  await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  client.clear();
});

describe("大厅账号卡片礼物墙", () => {
  it("无服务卡时也显示礼物墙，点亮统计与主页的可见礼物列表一致", async () => {
    await render();
    await settle(() => expect(textValues()).toContain("点亮 2/3"));
    expect(mocks.fetchWall).toHaveBeenCalledWith("71", "token", expect.any(AbortSignal));
    expect(button("查看礼物墙")).toBeTruthy();
    expect(button("主页")).toBeTruthy();
    expect(button("送礼")).toBeTruthy();
    expect(button("下单")).toBeUndefined();
  });

  it("有服务卡和管理权限时，礼物墙与服务卡及原有操作共同展示", async () => {
    mocks.fetchProfile.mockResolvedValue({ userId: 71, nickname: "小菲", games: [{ gameId: 1, gameName: "三角洲" }], clubId: "club-1" });
    mocks.fetchGame.mockResolvedValue({ skillCards: [{ companionServiceId: 1, gameId: 1, price: 400, modeName: "服务" }] });
    await render({ permissions: { canManageRoom: true, canMoveMembers: true } as CardProps["permissions"] });
    await settle(() => expect(textValues()).toContain("三角洲"));
    const texts = textValues();
    expect(texts.indexOf("礼物墙")).toBeLessThan(texts.indexOf("三角洲"));
    for (const label of ["查看礼物墙", "主页", "送礼", "下单", "踢出", "移动", "强制下麦"]) {
      expect(button(label)).toBeTruthy();
    }
  });

  it("自己和接待的卡片同样展示礼物墙", async () => {
    await render({ member: { userId: "52" } });
    await settle(() => expect(textValues()).toContain("点亮 2/3"));
    expect(mocks.fetchWall).toHaveBeenCalledWith("52", "token", expect.any(AbortSignal));
    expect(button("送礼")).toBeUndefined();
    await render({ member: { ...member, roleCode: "CLUB_SERVICE" } });
    await settle(() => expect(textValues()).toContain("点亮 2/3"));
    expect(button("查看礼物墙")).toBeTruthy();
    expect(button("下单")).toBeUndefined();
  });

  it("点击礼物墙关闭卡片，并携带当前成员及俱乐部进入礼物页签", async () => {
    await render();
    await act(async () => { button("查看礼物墙")!.props.onPress(); });
    expect(mocks.close).toHaveBeenCalledOnce();
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith({ pathname: "/profile", params: { userId: "71", clubId: "club-1", initialTab: "gift" } });
  });

  it("没有俱乐部参数仍可请求礼物墙并进入目标个人主页", async () => {
    await render({ clubId: undefined });
    await settle(() => expect(textValues()).toContain("点亮 2/3"));
    await act(async () => { button("查看礼物墙")!.props.onPress(); });
    expect(mocks.push).toHaveBeenCalledWith({ pathname: "/profile", params: { userId: "71", initialTab: "gift" } });
  });

  it("未点亮和空礼物列表展示真实零值", async () => {
    mocks.fetchWall.mockResolvedValue({ ...wall, gifts: [{ gift, lit: false, quantity: 0 }] });
    await render();
    await settle(() => expect(textValues()).toContain("点亮 0/1"));
    mocks.fetchWall.mockResolvedValue({ ...wall, gifts: [] });
    await render({ member: { userId: "72" } });
    await settle(() => expect(textValues()).toContain("点亮 0/0"));
  });

  it("切换成员不串用旧统计，晚到的旧成员响应不会覆盖新成员", async () => {
    let resolveOld!: (value: typeof wall) => void;
    mocks.fetchWall.mockReturnValueOnce(new Promise<typeof wall>((resolve) => { resolveOld = resolve; }));
    await render();
    expect(textValues()).toContain("加载中…");
    expect(textValues()).not.toContain("点亮 0/0");
    mocks.fetchWall.mockResolvedValue({ ...wall, gifts: [] });
    await render({ member: { userId: "72" } });
    await settle(() => expect(textValues()).toContain("点亮 0/0"));
    await act(async () => { resolveOld(wall); });
    expect(textValues()).not.toContain("点亮 2/3");
  });

  it("加载失败可点击重试，失败时不伪造统计或跳转", async () => {
    mocks.fetchWall.mockRejectedValueOnce(new Error("网络错误"));
    await render();
    await settle(() => expect(textValues()).toContain("加载失败，点击重试"));
    expect(textValues()).not.toContain("点亮 0/0");
    await act(async () => { button("重试加载礼物墙")!.props.onPress(); });
    await settle(() => expect(textValues()).toContain("点亮 2/3"));
    expect(mocks.close).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("关闭时不请求，重新打开会更新统计", async () => {
    await render({ member: null });
    expect(mocks.fetchWall).not.toHaveBeenCalled();
    await render();
    await settle(() => expect(textValues()).toContain("点亮 2/3"));
    await render({ member: null });
    const previousCalls = mocks.fetchWall.mock.calls.length;
    await act(async () => { await client.invalidateQueries({ queryKey: ["gift", "wall", "71"] }); });
    expect(mocks.fetchWall).toHaveBeenCalledTimes(previousCalls);
    mocks.fetchWall.mockResolvedValue({ ...wall, gifts: [] });
    await render();
    await settle(() => expect(textValues()).toContain("点亮 0/0"));
  });

  it("全局缓存尚未过期时，重新打开也刷新刚收到的礼物", async () => {
    await render();
    await settle(() => expect(textValues()).toContain("点亮 2/3"));
    await render({ member: null });
    mocks.fetchWall.mockResolvedValue({ ...wall, gifts: wall.gifts.map((item) => ({ ...item, lit: true })) });
    await render();
    await settle(() => expect(textValues()).toContain("点亮 3/3"));
  });
});

describe("频道大厅名片外框", () => {
  it.each([
    [true, true, 0],
    [false, true, 8],
    [true, false, 8],
  ])("仅接待查看已装备名片的成员时贴合管理栏：接待=%s，名片=%s", async (receptionist, equipped, expectedMargin) => {
    mocks.fetchProfile.mockResolvedValue({
      userId: 71, nickname: "小菲", games: [],
      appearance: equipped ? { card: { coverUrl: "https://example.com/card.png" } } : null,
    });
    await render({ permissions: { canManageRoom: true, canMoveMembers: true, canDispatchOrder: receptionist, canApproveMic: true } });
    await settle(() => expect(button("踢出")).toBeTruthy());
    await settle(() => {
      const row = renderer!.root.findAllByType("View" as ElementType).find((view) =>
        Array.isArray(view.props.style) && view.props.style.some((style: { marginTop?: number } | null) => style?.marginTop === 8),
      );
      expect(row).toBeTruthy();
      expect(Object.assign({}, ...row!.props.style.filter(Boolean)).marginTop).toBe(expectedMargin);
    });
  });

  it("没有装备名片时沿用原卡片的宽度、内边距和背景", async () => {
    await render();
    await settle(() => expect(textValues()).toContain("这是签名"));
    expect(cardStyles()).toMatchObject({
      width: "100%",
      maxWidth: 430,
      paddingTop: 24,
      paddingBottom: 24,
      backgroundColor: "rgba(37,37,37,0.5)",
    });
    expect(renderer!.root.findAllByType("PropMaterialBackground" as ElementType)).toHaveLength(0);
  });

  it.each([300, 375, 450])("装备名片时素材铺满 %ipt 屏宽，按比例保留留白", async (width) => {
    mocks.windowWidth = width;
    const scale = width / 375;
    mocks.fetchProfile.mockResolvedValue({
      userId: 71, nickname: "小菲", games: [],
      appearance: { card: { animationUrl: "https://example.com/member.svga", animationType: "SVGA" } },
    });
    await render();
    await settle(() => expect(cardStyles()).toMatchObject({
      width,
      maxWidth: "100%",
      minHeight: 446 * scale,
      paddingHorizontal: 12 * scale,
      paddingTop: 24 + 12 * scale,
      paddingBottom: 24 + 12 * scale,
    }));
    expect(renderer!.root.findByType("PropMaterialBackground" as ElementType).props.fill).toBe(true);
    expect(button("主页")).toBeTruthy();
  });
});
