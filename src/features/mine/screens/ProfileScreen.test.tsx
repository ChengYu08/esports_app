import { createRequire } from "node:module";
import type { ElementType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authState, route, push } = vi.hoisted(() => ({
  authState: {
    accessToken: "token-a",
    user: {
      id: "account-a",
      nickname: "我的昵称",
      signature: "",
      headImage: undefined,
      gender: 0,
      clubInfo: undefined,
    },
  },
  route: { userId: undefined as string | undefined, initialTab: undefined as string | string[] | undefined },
  push: vi.fn(),
}));

vi.mock("react-native", () => {
  class AnimatedValue {
    interpolate() {
      return new AnimatedValue();
    }
  }

  return {
    Dimensions: { get: () => ({ width: 375, height: 812 }) },
    Animated: {
      Value: AnimatedValue,
      View: "AnimatedView",
      FlatList: "FlatList",
      event: () => vi.fn(),
    },
    Pressable: "Pressable",
    Platform: {
      OS: "android",
      select: <T,>(options: { android: T }) => options.android,
    },
    ScrollView: "ScrollView",
    StyleSheet: {
      absoluteFill: {},
      create: <T,>(styles: T) => styles,
    },
    Text: "Text",
    View: "View",
  };
});
vi.mock("@fluentui/react-native-icons", () => ({
  ChevronLeft24Regular: "ChevronLeft24Regular",
  MoreHorizontal24Regular: "MoreHorizontal24Regular",
  Search24Regular: "Search24Regular",
  Star16Filled: "Star16Filled",
  Star16Regular: "Star16Regular",
}));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("react-native-pager-view", () => ({ default: "PagerView" }));
// 此处验证页面入口，动画由原生运行时负责；Node 环境只保留静态渲染契约。
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", FlatList: "FlatList", createAnimatedComponent: <T,>(component: T) => component },
  Extrapolation: { CLAMP: "clamp" },
  interpolate: () => 0,
  runOnJS: <T,>(callback: T) => callback,
  useAnimatedScrollHandler: () => vi.fn(),
  useAnimatedStyle: (factory: () => unknown) => factory(),
  useEvent: () => vi.fn(),
  useSharedValue: (value: unknown) => ({ value }),
}));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("expo-router", () => ({
  router: { back: vi.fn(), dismissTo: vi.fn(), push },
  useIsFocused: () => true,
  useLocalSearchParams: () => route,
}));
vi.mock("expo-status-bar", () => ({ StatusBar: "StatusBar" }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@esports/auth", () => ({
  useAuthStore: Object.assign(
    (selector: (state: typeof authState) => unknown) => selector(authState),
    { getState: () => authState },
  ),
}));
vi.mock("@/features/mine/hooks/use-profile-data", () => ({
  useProfileDetail: () => ({
    data: route.userId ? {
      userId: Number(route.userId), nickname: "小菲", signature: "", headImage: "avatar",
      followCount: 0, fansCount: 0, clubId: 7, clubName: "", orderCount: 0,
      onlineStatus: 0, gameStatus: 0, tagName: "", tagColor: "", games: [],
    } : undefined,
    isLoading: false,
    isError: false,
  }),
  useProfileCirclePosts: () => ({ isLoading: false, isError: false }),
  useProfileGameDetail: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
  }),
  useProfileReviews: () => ({
    data: { items: [] },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/features/gift/components/ProfileGiftWall", () => ({ ProfileGiftWall: "ProfileGiftWall" }));
vi.mock("@/features/circle/circle.api", () => ({ deleteMyCircleVideo: vi.fn() }));
vi.mock("@/features/circle/use-circle-blocked-users", () => ({ useCircleBlockedUserIds: () => new Set() }));
vi.mock("@/features/circle/components/CircleActionIcons", () => ({ CircleCommentHeartIcon: "Heart" }));
vi.mock("@/features/mine/hooks/use-user-follow", () => ({
  useUserFollowState: () => ({ data: undefined, isLoading: false }),
  useToggleUserFollow: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));
vi.mock("@/features/mine/hooks/use-customer-service-entry", () => ({
  useCustomerServiceEntry: () => ({
    entering: false,
    openCustomerService: vi.fn(),
  }),
}));
vi.mock("@/features/mine/blacklist", () => ({
  addToBlacklist: vi.fn(),
  isUserBlacklisted: vi.fn().mockResolvedValue(false),
  removeFromBlacklist: vi.fn(),
  subscribeBlacklist: vi.fn(() => vi.fn()),
}));
vi.mock("@/shared/audio/use-voice-player", () => ({
  useVoicePlayer: () => ({ stop: vi.fn(), toggle: vi.fn(), playingUrl: null }),
}));
vi.mock("@/shared/audio/VoicePlayButton", () => ({ VoicePlayButton: "VoicePlayButton" }));
vi.mock("@/shared/navigation/require-login", () => ({ requireLogin: () => true }));
vi.mock("@/shared/ui/CachedImage", () => ({ CachedImage: "CachedImage" }));
vi.mock("@/features/mine/components/JoinClubEntry", () => ({ JoinClubEntry: "JoinClubEntry" }));
vi.mock("@/shared/ui/app-toast", () => ({ showToast: vi.fn() }));
vi.mock("@/shared/ui/AppPrompt", () => ({ AppPrompt: "AppPrompt" }));
vi.mock("@/shared/ui/AsyncStates", () => ({ EmptyState: "EmptyState" }));
vi.mock("@/features/mine/components/CompanionOrderSheet", () => ({
  CompanionOrderSheet: "CompanionOrderSheet",
}));
vi.mock("@/features/mine/components/ProfileActionsSheet", () => ({
  ProfileActionsSheet: "ProfileActionsSheet",
}));
vi.mock("@/features/mine/components/ProfileSkeleton", () => ({
  ProfileGameSkeleton: "ProfileGameSkeleton",
  ProfileSkeleton: "ProfileSkeleton",
}));
vi.mock("@/features/mine/components/StarPaymentSheet", () => ({
  StarPaymentSheet: "StarPaymentSheet",
}));
vi.mock("@/features/order/order-query", () => ({
  invalidateOrderQueries: vi.fn(),
}));
vi.mock("@/features/order/notify-order-paid", () => ({ afterOrderPaidOpenChat: vi.fn() }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const nodeRequire = createRequire(import.meta.url);
nodeRequire.extensions[".png"] = (module) => {
  module.exports = 1;
};
nodeRequire.extensions[".webp"] = (module) => {
  module.exports = 1;
};
nodeRequire.extensions[".svg"] = (module) => {
  module.exports = 1;
};
nodeRequire.extensions[".ttf"] = (module) => {
  module.exports = 1;
};

const { default: ProfileScreen } = await import("./ProfileScreen");
const PressableHost = "Pressable" as unknown as ElementType;
let renderer: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  route.userId = undefined;
  route.initialTab = undefined;
});

afterEach(async () => {
  if (renderer) {
    await act(async () => renderer?.unmount());
  }
  renderer = undefined;
});

describe("ProfileScreen 个人资料入口", () => {
  it.each([{ initialTab: "gift" }, { initialTab: ["gift"] }])("礼物墙入口参数 $initialTab 直接显示正确的原生页签", async ({ initialTab }) => {
    route.userId = "71";
    route.initialTab = initialTab;
    await act(async () => { renderer = create(<ProfileScreen />); });
    const pager = renderer!.root.findByType("PagerView" as ElementType);
    expect(pager.props.initialPage).toBe(2);
    const tabs = renderer!.root.findAll((node) => node.props.tab === "礼物墙" && typeof node.props.onSelect === "function");
    expect(tabs.length).toBeGreaterThan(0);
    await act(async () => { tabs[0].props.onSelect("技能"); });
    expect(renderer!.root.findAll((node) => node.props.tab === "技能").length).toBeGreaterThan(0);
    // 初始页固定，用户之后手动切页不会被路由参数拉回。
    expect(pager.props.initialPage).toBe(2);
  });

  it.each([undefined, "unknown"])("普通或无效入口 %s 保持默认技能页签", async (initialTab) => {
    route.initialTab = initialTab;
    await act(async () => { renderer = create(<ProfileScreen />); });
    expect(renderer!.root.findByType("PagerView" as ElementType).props.initialPage).toBe(0);
  });

  it("自己的主页保留编辑个人资料且不显示右上角设置", async () => {
    await act(async () => {
      renderer = create(<ProfileScreen />);
    });

    const labels = renderer?.root
      .findAllByType(PressableHost)
      .map((node) => node.props.accessibilityLabel);
    expect(labels).toContain("编辑个人资料");
    expect(labels).not.toContain("设置");
    expect(renderer?.root.findAllByType(PressableHost).some((node) => node.findAllByType("Text" as unknown as ElementType).some((text) => text.props.children === "送礼"))).toBe(false);
  });

  it("他人主页的送礼入口打开目标私聊并请求直接展开礼物面板", async () => {
    route.userId = "71";
    await act(async () => { renderer = create(<ProfileScreen />); });
    const textHost = "Text" as unknown as ElementType;
    const actions = renderer!.root.findAllByType(PressableHost);
    const gift = actions.find((node) => node.findAllByType(textHost).some((text) => text.props.children === "送礼"));
    expect(gift).toBeTruthy();
    await act(async () => { await gift!.props.onPress(); });
    expect(push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/chat/[id]",
      params: { id: "71", title: "小菲", avatar: "avatar", clubId: "7", fromProfile: "1", openGift: "1" },
    });
  });
});
