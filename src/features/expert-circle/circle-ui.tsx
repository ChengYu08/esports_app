import { Search20Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useAuthStore } from "@esports/auth";
import { useEffect, useRef, useState } from "react";
import { AppState, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import type { Game } from "@/features/home/api/home.types";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { colors, radius } from "@/shared/theme/tokens";
import { MotionChoice } from "@/shared/motion/MotionChoice";
import { motionDuration, motionEasing } from "@/shared/motion/tokens";
import { getGameTabColors } from "./game-tab-colors";
import { ShakingPanda } from "./ShakingPanda";

export function CircleHeader({
  title,
  searchType = "user",
  backgroundColor,
  emphasized = false,
}: {
  title: string;
  searchType?: "user" | "club";
  backgroundColor?: string;
  emphasized?: boolean;
}) {
  return (
    <View style={[ui.header, emphasized && ui.emphasizedHeader, backgroundColor ? { backgroundColor } : undefined]}>
      <Text accessibilityRole="header" style={[ui.title, emphasized && ui.emphasizedTitle]}>
        {title}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`搜索${searchType === "club" ? "圈子" : "大神"}`}
        onPress={() =>
          router.push({ pathname: "/search", params: { type: searchType } })
        }
        style={ui.search}
      >
        <Search20Regular width={17} height={17} color={ui.searchText.color} />
        <Text style={ui.searchText}>搜索</Text>
      </Pressable>
    </View>
  );
}

export function CircleTabs<T extends string>({
  items,
  value,
  onChange,
  compact = false,
}: {
  items: readonly { key: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  compact?: boolean;
}) {
  const [positions, setPositions] = useState<Record<string, { x: number; width: number }>>({});
  const indicatorX = useSharedValue(0);
  const measured = useRef(false);
  const position = positions[value];
  useEffect(() => {
    if (compact || !position) {
      return;
    }
    const nextX = position.x + (position.width - 22) / 2;
    indicatorX.set(measured.current
      ? withTiming(nextX, { duration: motionDuration.state, easing: motionEasing.out, reduceMotion: ReduceMotion.System })
      : nextX);
    measured.current = true;
  }, [compact, position, indicatorX]);
  const indicatorStyle = useAnimatedStyle(() => ({ transform: [{ translateX: indicatorX.get() }] }));
  return (
    <View style={[ui.tabs, compact && ui.compactTabs]}>
      {items.map((item) => (
        <MotionChoice
          key={item.key}
          selected={item.key === value}
          inactiveColor={compact ? "#FFF" : "transparent"}
          activeColor={compact ? "#FFF0F4" : "transparent"}
          inactiveBorderColor={compact ? "#E7E8ED" : "transparent"}
          activeBorderColor={compact ? "#FFC9D6" : "transparent"}
          accessibilityRole="tab"
          accessibilityLabel={item.label}
          accessibilityState={{ selected: item.key === value }}
          onPress={() => onChange(item.key)}
          onLayout={compact ? undefined : (event) => {
            const { x, width } = event.nativeEvent.layout;
            setPositions((current) => current[item.key]?.x === x && current[item.key]?.width === width
              ? current
              : { ...current, [item.key]: { x, width } });
          }}
          style={[
            ui.tab,
            compact && ui.pill,
          ]}
        >
          <Text
            style={[
              compact ? ui.pillText : ui.tabText,
              item.key === value &&
                (compact ? ui.pillTextSelected : ui.tabSelected),
            ]}
          >
            {item.label}
          </Text>
        </MotionChoice>
      ))}
      {!compact ? <Animated.View pointerEvents="none" style={[ui.indicator, indicatorStyle, { opacity: position ? 1 : 0 }]} /> : null}
    </View>
  );
}

const ALL_GAME_TAB_COLORS = {
  background: "#FCEBF0",
  border: "#F5DFE6",
  selectedBackground: "#FFDDE7",
  selectedBorder: "#E99BB3",
  selectedText: "#A5224D",
};

export function CircleGameFilter({
  games,
  value,
  onChange,
  tintedTabs = false,
}: {
  games: Game[];
  value: string;
  onChange: (id: string) => void;
  tintedTabs?: boolean;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={ui.games}
    >
      {[{ id: "", name: "全部" } as const, ...games].map((game) => {
        const id = String(game.id);
        const selected = id === value;
        const palette = tintedTabs
          ? (game.id === "" ? ALL_GAME_TAB_COLORS : getGameTabColors(game))
          : undefined;
        return (
          <MotionChoice
            key={id}
            selected={selected}
            inactiveColor={palette?.background}
            inactiveBorderColor={palette?.border}
            activeColor={palette?.selectedBackground ?? "#FFF0F4"}
            activeBorderColor={palette?.selectedBorder ?? "#FFC9D6"}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(id)}
            style={ui.game}
          >
            <Text style={[
              ui.gameText,
              selected && ui.gameTextSelected,
              selected && palette && { color: palette.selectedText },
            ]}>
              {game.name}
            </Text>
          </MotionChoice>
        );
      })}
    </ScrollView>
  );
}

export function openCircleMatch() {
  const auth = useAuthStore.getState();
  router.navigate(
    auth.accessToken && auth.user ? "/(tabs)/quick-match" : "/login",
  );
}

export function CircleActions({ active }: { active: boolean }) {
  const reducedMotion = useReducedMotion();
  const mascotLift = useSharedValue(0);
  useEffect(() => {
    if (!active || reducedMotion) {
      return;
    }
    const resetMotion = () => {
      cancelAnimation(mascotLift);
      mascotLift.set(0);
    };
    const updateMotion = (state: string) => {
      resetMotion();
      if (state === "active") {
        mascotLift.set(withRepeat(withTiming(1, {
          duration: 1450,
          easing: motionEasing.inOut,
          reduceMotion: ReduceMotion.System,
        }), -1, true, undefined, ReduceMotion.System));
      }
    };
    const subscription = AppState.addEventListener("change", updateMotion);
    updateMotion(AppState.currentState);
    return () => {
      subscription.remove();
      resetMotion();
    };
  }, [active, mascotLift, reducedMotion]);
  const certificationMotion = useAnimatedStyle(() => {
    const lift = mascotLift.get();
    return { transform: [{ translateY: -3 * lift }, { rotate: `${2 * lift}deg` }] };
  });

  const openCertification = () => {
    const auth = useAuthStore.getState();
    router.push(auth.accessToken && auth.user ? "/become-playmate" : "/login");
  };
  return (
    <View style={ui.actions}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="找大神一起玩"
        onPress={openCircleMatch}
        style={[ui.action, ui.matchAction]}
      >
        <LinearGradient
          colors={["#FFE9DE", "#FFD7CE"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={[ui.actionContent, actionStyles.copy]}>
          <Text style={ui.actionTitle}>找大神一起玩</Text>
          <Text style={[ui.actionHint, ui.matchActionHint, actionStyles.hint]}>
            找个搭子，一起上分
          </Text>
        </View>
        <ShakingPanda active={active} style={actionStyles.matchCharacter} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="成为圈内大神，前往认证"
        onPress={openCertification}
        style={[ui.action, ui.certificationAction]}
      >
        <LinearGradient
          colors={["#EDE9FB", "#DCD5F6"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={[ui.actionContent, actionStyles.copy]}>
          <Text style={ui.actionTitle}>成为圈内大神</Text>
          <Text style={[ui.actionHint, ui.certificationActionHint, actionStyles.hint]}>
            把热爱玩成实力
          </Text>
        </View>
        <Animated.View
          pointerEvents="none"
          style={[actionStyles.expertCharacter, certificationMotion]}
        >
          <Image
            source={require("../../../assets/images/circle-expert-mascot.png")}
            contentFit="contain"
            accessible={false}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </Pressable>
    </View>
  );
}

const actionStyles = StyleSheet.create({
  copy: { flex: 0, width: "75%", zIndex: 1, gap: 5 },
  hint: { fontSize: 10, lineHeight: 15 },
  matchCharacter: { position: "absolute", width: 68, height: 58, right: -3, bottom: -4 },
  expertCharacter: { position: "absolute", width: 51, height: 82, right: -3, bottom: -15 },
});

export const ui = StyleSheet.create({
  content: { flex: 1 },
  screen: { flex: 1, backgroundColor: "#F6F7F9" },
  header: {
    height: 54,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFF",
  },
  emphasizedHeader: { height: "auto", minHeight: 54, paddingHorizontal: 16, paddingVertical: 5, gap: 12 },
  title: { fontSize: 22, fontWeight: "700", color: "#20212B" },
  emphasizedTitle: { fontSize: 25, fontWeight: "800", color: colors.textStrong, flexShrink: 1 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#E3E8EF",
    paddingHorizontal: 17,
    paddingVertical: 8,
    borderRadius: 20,
  },
  searchText: { fontSize: 12, color: "#4B5563" },
  tabs: {
    flexDirection: "row",
    alignItems: "center",
    gap: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 3,
  },
  tab: { paddingVertical: 10, position: "relative" },
  tabText: { fontSize: 17, fontWeight: "600", color: "#9B9DA5" },
  tabSelected: { color: "#20212B", fontWeight: "700" },
  indicator: {
    position: "absolute",
    width: 22,
    height: 3,
    borderRadius: 3,
    backgroundColor: "#FF315A",
    bottom: 4,
    left: 0,
  },
  compactTabs: { paddingTop: 4, paddingBottom: 8, gap: 8 },
  rankingFilters: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" },
  pill: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    backgroundColor: "#FFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E7E8ED",
  },
  pillSelected: { backgroundColor: "#FFF0F4", borderColor: "#FFC9D6" },
  pillText: { fontSize: 12, color: "#71747E" },
  pillTextSelected: { color: "#D73560", fontWeight: "600" },
  games: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  game: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#E8E9EE",
  },
  gameSelected: { backgroundColor: "#FFF0F4", borderColor: "#FFC9D6" },
  gameText: { fontSize: 12, color: "#686C78" },
  gameTextSelected: { color: "#D73560", fontWeight: "600" },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 6,
  },
  action: {
    flex: 1,
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    gap: 8,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  matchAction: { backgroundColor: "#FFE9DE", borderColor: "#F5CFC6" },
  certificationAction: { backgroundColor: "#EDE9FB", borderColor: "#DCD4EE" },
  actionContent: { flex: 1, gap: 4 },
  actionTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    color: colors.textStrong,
  },
  actionHint: {
    fontSize: 11,
    lineHeight: 16,
  },
  matchActionHint: { color: "#845B5A" },
  certificationActionHint: { color: "#6D6385" },
  listHeader: { marginHorizontal: -12 },
  listContent: { flexGrow: 1, paddingHorizontal: 12 },
  listCell: {
    flex: 1,
    maxWidth: "50%",
    paddingHorizontal: 4,
    paddingBottom: 10,
  },
});
