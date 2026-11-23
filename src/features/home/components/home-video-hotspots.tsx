import { useCallback, useState } from "react";
import {
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from "react-native";

import {
  HOME_VIDEO_HOTSPOTS,
  projectHotspotToViewport,
  type HomeVideoHotspotAction,
  type HotspotViewport,
} from "@/features/home/home-video-hotspots";

type HomeVideoHotspotsProps = {
  onGameClubPress: () => void;
  onPanzhiClubPress: () => void;
  onGameGodPress: () => void;
  onRankingPress: () => void;
  onQuickMatchPress: () => void;
};

export function HomeVideoHotspots({
  onGameClubPress,
  onPanzhiClubPress,
  onGameGodPress,
  onRankingPress,
  onQuickMatchPress,
}: HomeVideoHotspotsProps) {
  const [viewport, setViewport] = useState<HotspotViewport>({
    width: 0,
    height: 0,
  });
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setViewport((current) => {
      if (current.width === width && current.height === height) {
        return current;
      }
      return { width, height };
    });
  }, []);
  const handlers: Record<HomeVideoHotspotAction, () => void> = {
    gameClub: onGameClubPress,
    panzhiClub: onPanzhiClubPress,
    gameGod: onGameGodPress,
    ranking: onRankingPress,
    quickMatch: onQuickMatchPress,
  };

  return (
    <View
      onLayout={handleLayout}
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
    >
      {HOME_VIDEO_HOTSPOTS.map((hotspot) => (
        <Pressable
          key={hotspot.id}
          accessibilityLabel={hotspot.accessibilityLabel}
          accessibilityRole="button"
          onPress={handlers[hotspot.action]}
          style={[
            styles.hotspot,
            projectHotspotToViewport(hotspot.frame, viewport),
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  hotspot: {
    position: "absolute",
  },
});
