import { StyleSheet, View } from "react-native";

import type { HomeTopBannerSlot } from "@/features/home/api/home.types";
import { HomeBannerCard } from "./HomeBannerCard";
import { HomeBannerCarousel } from "./HomeBannerCarousel";

export function HomeTopBanner({
  slot,
  paused = false,
}: {
  slot: HomeTopBannerSlot | null;
  paused?: boolean;
}) {
  if (!slot || slot.items.length === 0) {
    return null;
  }

  return (
    <View style={styles.floor}>
      {slot.items.length > 1 ? (
        <HomeBannerCarousel slot={slot} paused={paused} />
      ) : (
        <HomeBannerCard
          banner={slot.items[0]}
          label={slot.name}
          style={styles.card}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  floor: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  card: { width: "100%", aspectRatio: 343 / 80 },
});
