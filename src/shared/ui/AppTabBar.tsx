import { useMatchTabAction } from "@/features/expert-circle/match-tab-action";
import { MatchTabButton } from "@/features/expert-circle/MatchTabButton";
import { MotionBadge } from "@/shared/motion/MotionBadge";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { useAuthStore } from "@esports/auth";
import { Image } from "expo-image";
import { router, useIsFocused } from "expo-router";
import { Fragment, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  ReduceMotion,
  cancelAnimation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useMessageStore } from "@/features/message/message-store";
import {
  formatUnreadCount,
  sumVisibleUnreadCount,
} from "@/features/message/message-unread";
import { motionEasing } from "@/shared/motion/tokens";
import {
  getProtectedNavigationAction,
  getTabPressAction,
  type AppTab,
} from "@/shared/navigation/tab-access";
import { layout } from "@/shared/theme/tokens";
import { AppPrompt } from "@/shared/ui/AppPrompt";

type AppTabBarProps = {
  state: { index: number; routes: { name: string }[] };
  navigation: { navigate: (name: string) => void };
};

const TAB_CONTENT_HEIGHT = layout.tabBarHeight;
const TAB_ITEM_HEIGHT = 46;
const BAR_TOP_OFFSET = 12;
// 隐藏诊断入口：3 秒内连点消息 tab 5 次，弹窗展示本次启动的回补消息条数
const DIAGNOSTIC_TAP_THRESHOLD = 5;
const DIAGNOSTIC_TAP_WINDOW_MS = 3_000;

// react-hooks/purity 禁止在组件里直接调用 Date.now，时间获取封装在模块级
function nowMs() {
  return Date.now();
}

const items = [
  {
    route: "index",
    label: "首页",
    icon: require("../../../assets/svgs/tab-home.svg"),
    selectedIcon: require("../../../assets/svgs/tab-home-selected.svg"),
  },
  {
    route: "discover",
    label: "扩圈",
    // 扩圈入口沿用现有社区图标。
    icon: require("../../../assets/svgs/tab-community.svg"),
    selectedIcon: require("../../../assets/svgs/tab-community-selected.svg"),
  },
  {
    route: "message",
    label: "圈友",
    icon: require("../../../assets/svgs/tab-message.svg"),
    selectedIcon: require("../../../assets/svgs/tab-message-selected.svg"),
  },
  {
    route: "mine",
    label: "我的",
    icon: require("../../../assets/svgs/tab-mine.svg"),
    selectedIcon: require("../../../assets/svgs/tab-mine-selected.svg"),
  },
] as const;

function AppTabVisual({
  item,
  selected,
  unreadLabel,
}: {
  item: (typeof items)[number];
  selected: boolean;
  unreadLabel: string;
}) {
  const progress = useSharedValue(selected ? 1 : 0);
  const flip = useSharedValue(1);
  const wasSelected = useRef(selected);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const newlySelected = selected && !wasSelected.current;
    wasSelected.current = selected;
    cancelAnimation(flip);
    if (newlySelected && !reducedMotion) {
      flip.set(0);
      flip.set(withTiming(1, {
        duration: 420,
        easing: motionEasing.out,
        reduceMotion: ReduceMotion.System,
      }));
    } else {
      flip.set(1);
    }
    return () => cancelAnimation(flip);
  }, [selected, reducedMotion, flip]);

  useEffect(() => {
    progress.set(
      withTiming(selected ? 1 : 0, {
        duration: 140,
        easing: motionEasing.out,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [progress, selected]);

  const iconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 1], [0.82, 1]),
    transform: [
      { perspective: 320 },
      { rotateY: `${flip.get() * 360}deg` },
      { translateY: interpolate(progress.get(), [0, 1], [0, -2]) },
      { scale: interpolate(progress.get(), [0, 1], [1, 1.08]) },
    ],
  }));
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.get(), [0, 1], ["#979799", "#0D0D0F"]),
    opacity: interpolate(progress.get(), [0, 1], [0.82, 1]),
  }));

  return (
    <View style={styles.bottomItem}>
      <View style={styles.iconContainer}>
        <Animated.View style={iconStyle}>
          <Image
            source={selected ? item.selectedIcon : item.icon}
            style={styles.bottomIcon}
          />
        </Animated.View>
        {item.route === "message" ? (
          <MotionBadge
            label={unreadLabel}
            style={styles.badge}
            textStyle={styles.badgeText}
          />
        ) : null}
      </View>
      <Animated.Text
        style={[
          styles.bottomLabel,
          selected && styles.bottomActive,
          labelStyle,
        ]}
      >
        {item.label}
      </Animated.Text>
    </View>
  );
}

export function AppTabBar({ state, navigation }: AppTabBarProps) {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const isAuthenticated = useAuthStore((authState) =>
    Boolean(authState.accessToken && authState.user),
  );
  const userId = useAuthStore((authState) => authState.user?.id);
  const unreadCount = useMessageStore((messageState) =>
    sumVisibleUnreadCount(
      messageState.conversations,
      userId,
      messageState.blacklistedUserIds,
    ),
  );
  const unreadLabel = formatUnreadCount(unreadCount);
  const activeRoute = state.routes[state.index]?.name;
  const matchAction = useMatchTabAction((state) => state.action);
  const compensatedCount = useMessageStore(
    (messageState) => messageState.compensatedCount,
  );
  const [diagnosticVisible, setDiagnosticVisible] = useState(false);
  const [diagnosticTaps, setDiagnosticTaps] = useState({
    count: 0,
    windowStartAt: 0,
  });
  const handleTabPress = (tab: AppTab) => {
    if (tab === "message") {
      const tapAt = nowMs();
      const withinWindow =
        tapAt - diagnosticTaps.windowStartAt <= DIAGNOSTIC_TAP_WINDOW_MS;
      const count = withinWindow ? diagnosticTaps.count + 1 : 1;
      if (count >= DIAGNOSTIC_TAP_THRESHOLD) {
        setDiagnosticTaps({ count: 0, windowStartAt: 0 });
        setDiagnosticVisible(true);
      } else {
        setDiagnosticTaps({
          count,
          windowStartAt: withinWindow ? diagnosticTaps.windowStartAt : tapAt,
        });
      }
    } else {
      setDiagnosticTaps({ count: 0, windowStartAt: 0 });
    }
    const action = getTabPressAction(tab, isAuthenticated);
    if (action.type === "login") {
      router.replace("/login");
      return;
    }
    navigation.navigate(action.tab);
  };

  const handleMainButtonPress = () => {
    setDiagnosticTaps({ count: 0, windowStartAt: 0 });
    const action = getProtectedNavigationAction("match", isAuthenticated);
    if (action.type === "login") {
      router.replace("/login");
      return;
    }
    navigation.navigate("quick-match");
  };

  const renderTabItem = (item: (typeof items)[number]) => {
    const selected = activeRoute === item.route;

    return (
      <Pressable
        key={item.route}
        accessibilityRole="tab"
        accessibilityLabel={
          item.route === "message" && unreadLabel
            ? `${item.label}，${unreadLabel}条未读`
            : item.label
        }
        accessibilityState={{ selected }}
        feedback="button"
        haptic={selected ? undefined : "selection"}
        style={styles.tabSlot}
        onPress={() => handleTabPress(item.route)}
      >
        <AppTabVisual
          item={item}
          selected={selected}
          unreadLabel={unreadLabel}
        />
      </Pressable>
    );
  };

  const renderTabOrMainButton = (item: (typeof items)[number]) => {
    if (item.route === "message") {
      return (
        <Fragment key={`${item.route}-with-main`}>
          <MatchTabButton
            onPress={
              activeRoute === "quick-match" && matchAction
                ? matchAction.onPress
                : handleMainButtonPress
            }
            label={
              activeRoute === "quick-match"
                ? matchAction?.label ?? "开始匹配"
                : "匹配"
            }
            disabled={
              activeRoute === "quick-match" && Boolean(matchAction?.disabled)
            }
            busy={activeRoute === "quick-match" && Boolean(matchAction?.busy)}
            idle={focused && activeRoute === "quick-match"}
          />
          {renderTabItem(item)}
        </Fragment>
      );
    }
    return renderTabItem(item);
  };

  return (
    <View
      style={[styles.bottom, { height: TAB_CONTENT_HEIGHT + insets.bottom }]}
    >
      <View
        style={[
          styles.barFill,
          {
            bottom: 0,
            height: TAB_CONTENT_HEIGHT - BAR_TOP_OFFSET + insets.bottom,
            backgroundColor: "#FFFFFF",
            borderTopColor: "#F5F5F5",
          },
        ]}
      />
      <View style={styles.iconArea}>
        {items.map((item) => renderTabOrMainButton(item))}
      </View>
      <AppPrompt
        visible={diagnosticVisible}
        title="消息统计"
        message={`本次启动回补消息：${compensatedCount} 条`}
        onConfirm={() => setDiagnosticVisible(false)}
      />
    </View>
  );
}

export const HomeBottomNav = AppTabBar;

const styles = StyleSheet.create({
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "transparent",
  },
  barFill: {
    position: "absolute",
    left: 0,
    right: 0,
    backgroundColor: "#FFFFFF",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#F5F5F5",
  },
  iconArea: {
    height: TAB_CONTENT_HEIGHT,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
  },
  tabSlot: {
    flex: 1,
    height: TAB_ITEM_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  bottomItem: {
    width: 46,
    height: TAB_ITEM_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  iconContainer: {
    width: 24,
    height: 24,
    position: "relative",
  },
  bottomIcon: { width: 24, height: 24 },
  badge: {
    position: "absolute",
    top: 1,
    left: 16,
    minWidth: 16,
    minHeight: 16,
    paddingHorizontal: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FE4267",
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    lineHeight: 13,
    fontWeight: "400",
  },
  bottomLabel: {
    color: "#979799",
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "400",
    textAlign: "center",
  },
  bottomActive: {
    color: "#0D0D0F",
    fontWeight: "600",
  },
});
