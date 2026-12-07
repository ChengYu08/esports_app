import { Dismiss24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import type { MemberBenefit } from "../api/member.api";

const background = require("../../../../assets/mine/member/benefit-dialog-bg.png");
const GAP = 16;

type Props = {
  items: MemberBenefit[];
  initialIndex: number;
  onClose: () => void;
};

export function MemberBenefitCarousel({ items, initialIndex, onClose }: Props) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(295, width - 48);
  const scale = cardWidth / 295;
  const interval = cardWidth + GAP;
  const sidePadding = (width - cardWidth) / 2;
  const scrollRef = useRef<ScrollView>(null);
  const positioned = useRef(false);
  const [activeIndex, setActiveIndex] = useState(initialIndex);

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="关闭权益详情" onPress={onClose} />
        <View style={styles.content}>
          <ScrollView
            ref={scrollRef}
            horizontal
            style={{ flexGrow: 0, height: 370 * scale }}
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={interval}
            snapToAlignment="start"
            disableIntervalMomentum
            contentOffset={{ x: initialIndex * interval, y: 0 }}
            contentContainerStyle={{ paddingHorizontal: sidePadding, gap: GAP }}
            onContentSizeChange={() => {
              if (!positioned.current) {
                positioned.current = true;
                scrollRef.current?.scrollTo({ x: initialIndex * interval, animated: false });
              }
            }}
            onMomentumScrollEnd={(event) => {
              const index = Math.round(event.nativeEvent.contentOffset.x / interval);
              setActiveIndex(Math.max(0, Math.min(items.length - 1, index)));
            }}
          >
            {items.map((item) => {
              const imageUrl = item.appIntroImageUrl || item.introImageUrl;
              return (
                <View key={String(item.id)} style={[styles.card, { width: cardWidth, height: 370 * scale }]}>
                  <LinearGradient colors={["#141413", "#1F1E1C"]} style={StyleSheet.absoluteFill} />
                  <Image source={background} contentFit="fill" style={StyleSheet.absoluteFill} />
                  <View style={{ paddingHorizontal: 24 * scale, paddingTop: 31 * scale }}>
                    <Text numberOfLines={1} style={[styles.title, { fontSize: 20 * scale, lineHeight: 28 * scale }]}>{item.benefitName}</Text>
                    <Text numberOfLines={1} style={[styles.subtitle, { marginTop: 4 * scale, fontSize: 12 * scale, lineHeight: 18 * scale }]}>{item.subDescription?.trim() || (item.comingSoon ? "敬请期待" : " ")}</Text>
                    <LinearGradient colors={["rgba(255,248,235,0.05)", "rgba(255,248,235,0.4)", "rgba(255,248,235,0.05)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 1, marginTop: 16 * scale }} />
                    {imageUrl ? <Image source={{ uri: imageUrl }} contentFit="contain" style={{ width: 247 * scale, height: 247 * scale }} /> : null}
                  </View>
                </View>
              );
            })}
          </ScrollView>
          <View style={styles.pagination} accessibilityLabel={`第 ${activeIndex + 1} 项，共 ${items.length} 项`}>
            {items.map((item, index) => <View key={String(item.id)} style={[styles.dot, index === activeIndex && styles.activeDot]} />)}
          </View>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="关闭权益详情" style={styles.close}>
            <Dismiss24Regular color="#FFFFFF" width={24} height={24} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.7)" },
  content: { alignItems: "center" },
  card: { borderRadius: 8, overflow: "hidden" },
  title: { color: "#FAEFE4", fontWeight: "500", textAlign: "center", includeFontPadding: false },
  subtitle: { color: "rgba(250,239,228,0.6)", textAlign: "center", includeFontPadding: false },
  pagination: { height: 16, marginTop: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, flexWrap: "wrap", paddingHorizontal: 16 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.35)" },
  activeDot: { width: 12, backgroundColor: "#FFFFFF" },
  close: { marginTop: 16, width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: "rgba(255,255,255,0.8)", alignItems: "center", justifyContent: "center" },
});
