import type { GodListItem } from "@/features/god/api/god.api";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import { FadeInImage } from "@/shared/ui/FadeInImage";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";

/** 标签放在封面内，正文保持相同层级，双列价格不随标签有无错位。 */
export const ExpertCard = memo(function ExpertCard({
  item,
}: {
  item: GodListItem;
}) {
  const online = item.onlineStatus === 1;
  const busy = item.gameStatus === 1;
  const gameName = item.gameName.trim();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gameName ? `查看大神${item.nickname}，${gameName}` : `查看大神${item.nickname}`}
      onPress={() =>
        router.push({
          pathname: "/profile",
          params: { userId: String(item.userId), clubId: String(item.clubId) },
        })
      }
      style={styles.card}
    >
      <View testID="expert-card-cover" style={styles.cover}>
        <FadeInImage
          source={
            item.avatar
              ? { uri: item.avatar }
              : require("../../../assets/images/icon.png")
          }
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
        <View style={styles.status}>
          <View
            style={[
              styles.dot,
              {
                backgroundColor: online
                  ? busy
                    ? "#FFA84C"
                    : "#2BCB8E"
                  : "#B1B3BA",
              },
            ]}
          />
          <Text
            style={[
              styles.statusText,
              { color: online ? (busy ? "#C8771F" : "#139C6E") : "#8B8D96" },
            ]}
          >
            {online ? (busy ? "游戏中" : "在线") : "离线"}
          </Text>
        </View>
        {item.tagName ? (
          <>
            <LinearGradient
              pointerEvents="none"
              colors={["transparent", "rgba(21,23,36,0.3)"]}
              style={styles.coverShade}
            />
            <View style={[styles.tag, { backgroundColor: item.tagColor || "#8A73C9" }]}>
              <Text numberOfLines={1} style={styles.tagText}>{item.tagName}</Text>
            </View>
          </>
        ) : null}
      </View>
      <View testID="expert-card-details" style={styles.body}>
        <View style={styles.nameRow}>
          <Text numberOfLines={1} style={styles.name}>
            {item.nickname}
          </Text>
          {item.sex === 1 || item.sex === 2 ? (
            <Image
              source={
                item.sex === 1
                  ? require("../../../assets/svgs/gender-male.svg")
                  : require("../../../assets/svgs/gender-female.svg")
              }
              style={styles.sex}
            />
          ) : null}
        </View>
        <View style={styles.gameRow}>
          {gameName ? (
            <Text numberOfLines={1} style={styles.gameName}>{gameName}</Text>
          ) : null}
        </View>
        <View testID="expert-price-row" style={styles.priceRow}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.price}>
            {item.price}<Text style={styles.unit}> 钻石起</Text>
          </Text>
          <Text numberOfLines={1} style={styles.ordersText}>{item.orderCount} 单</Text>
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    backgroundColor: "#FFF",
    overflow: "hidden",
    flex: 1,
  },
  cover: { aspectRatio: 1.35, backgroundColor: "#E7E9EE" },
  status: {
    position: "absolute",
    left: 7,
    top: 7,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 3,
    flexDirection: "row",
    gap: 3,
    alignItems: "center",
  },
  dot: { width: 4, height: 4, borderRadius: 2 },
  statusText: { fontSize: 10, fontWeight: "600" },
  coverShade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 44 },
  ordersText: { fontSize: 10, lineHeight: 16, color: "#9297A3", flexShrink: 0 },
  body: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 11, gap: 4, minHeight: 89, flex: 1 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 20 },
  name: { flex: 1, fontSize: 13, lineHeight: 20, fontWeight: "600", color: "#282B35" },
  sex: { width: 13, height: 13 },
  gameRow: { minHeight: 16 },
  gameName: { fontSize: 11, lineHeight: 16, color: "#626A79" },
  tag: {
    position: "absolute",
    left: 8,
    bottom: 8,
    maxWidth: "85%",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.35)",
  },
  tagText: { fontSize: 10, lineHeight: 13, color: "#FFF", fontWeight: "600" },
  priceRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 4, minHeight: 24, marginTop: "auto" },
  price: { color: "#FF315A", fontSize: 17, lineHeight: 24, fontWeight: "700", flexShrink: 1 },
  unit: { color: "#9297A3", fontSize: 10, fontWeight: "400" },
});
