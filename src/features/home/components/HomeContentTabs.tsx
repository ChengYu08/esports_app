import {
  HOME_CONTENT_TABS,
  type HomeContentTab,
} from "@/features/home/home-tabs";
import { radius, spacing } from "@/shared/theme/tokens";
import { SYSTEM_FONT } from "@/shared/theme/typography";
import { Image } from "expo-image";
import { memo, useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import Animated, {
  FadeIn,
  FadeOut,
  ReduceMotion,
} from "react-native-reanimated";

const godBackground = require("../../../../assets/home/home-content-god.png");
const clubBackground = require("../../../../assets/home/home-content-club.png");

const SELECTED_ENTER = FadeIn.duration(160)
  .withInitialValues({ opacity: 0 })
  .reduceMotion(ReduceMotion.System);
const SELECTED_EXIT = FadeOut.duration(120).reduceMotion(ReduceMotion.System);

type HomeContentTabsProps = {
  value: HomeContentTab;
  onChange: (value: HomeContentTab) => void;
};

export const HomeContentTabs = memo(function HomeContentTabs({
  value,
  onChange,
}: HomeContentTabsProps) {
  const selectGod = useCallback(() => {
    onChange("god");
  }, [onChange]);
  const selectClub = useCallback(() => {
    onChange("club");
  }, [onChange]);

  return (
    <View accessibilityRole="tablist" style={styles.content}>
      {HOME_CONTENT_TABS.map((item) => {
        const selected = item.key === value;
        const onPress = item.key === "god" ? selectGod : selectClub;
        const background = item.key === "god" ? godBackground : clubBackground;

        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected }}
            onPress={onPress}
            style={styles.item}
          >
            <Image
              source={background}
              contentFit="fill"
              pointerEvents="none"
              style={styles.background}
            />
            <Text style={[styles.label, selected && styles.labelSelected]}>
              {item.label}
            </Text>
            {selected ? (
              <Animated.View
                pointerEvents="none"
                entering={SELECTED_ENTER}
                exiting={SELECTED_EXIT}
                style={styles.selected}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  content: {
    flexDirection: "row",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  item: {
    width: 109,
    height: 56,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  background: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: 109,
    height: 56,
  },
  selected: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderColor: "#FE4267",
    borderWidth: 1.5,
    borderRadius: radius.md,
  },
  label: {
    position: "absolute",
    right: 5,
    bottom: 4,
    fontFamily: SYSTEM_FONT,
    fontSize: 8,
    lineHeight: 12,
    fontWeight: "500",
    color: "#656566",
  },
  labelSelected: { color: "#FE4267", fontWeight: "600" },
});
