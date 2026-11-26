import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "@/shared/theme/tokens";
import { getDDinProStyle, SYSTEM_FONT } from "@/shared/theme/typography";
import { CachedImage } from "@/shared/ui/CachedImage";
import { canRechargeCard, cardTextColor, diamond } from "./panxiang-card";
import type { PanxiangCard } from "./panxiang-card.api";

type Props = {
  card: PanxiangCard;
  showingSale: boolean;
  purchaseDisabled: boolean;
  onIntro: () => void;
  onPurchase: () => void;
  onRecords: () => void;
  onRecharge: () => void;
  onUse: () => void;
};

export function ClubPanxiangCard({
  card, showingSale, purchaseDisabled, onIntro, onPurchase, onRecords, onRecharge, onUse,
}: Props) {
  const color = cardTextColor(card.textColor);
  const textStyle = { color };
  const buyTime = card.buyTime?.replace("T", " ").slice(0, 16) || "-";
  const disabled = showingSale && purchaseDisabled;

  return (
    <View style={styles.card}>
      {card.bgUrl ? (
        <CachedImage source={card.bgUrl} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="center" />
      ) : (
        <LinearGradient
          colors={["#5B6470", "#2C3038"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View style={styles.body}>
        <View style={styles.heading}>
          <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.name, textStyle]}>{card.cardName}</Text>
          {card.intro?.trim() ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`查看${card.cardName}完整介绍`}
              hitSlop={8}
              onPress={onIntro}
              style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
            >
              <Text style={[styles.link, textStyle]}>介绍</Text>
            </Pressable>
          ) : null}
        </View>
        <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.discount, textStyle]}>
          {card.discountText || (card.discountRate != null ? `下单享受${card.discountRate}折优惠` : "订单折扣")}
        </Text>
        {showingSale ? (
          <View style={styles.saleFooter}>
            <Text numberOfLines={1} style={[styles.amount, textStyle]}>{diamond(card.price)}</Text>
            <Text style={[styles.unit, textStyle]}>钻石</Text>
          </View>
        ) : (
          <View style={styles.ownedFooter}>
            <View style={styles.balanceAndLinks}>
              <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.balance, textStyle]}>
                卡余额 <Text style={styles.balanceAmount}>{diamond(card.balance)}</Text> 钻石
              </Text>
              <Pressable accessibilityRole="button" onPress={onRecords} hitSlop={6} style={styles.linkButton}>
                <Text style={[styles.link, textStyle]}>明细</Text>
              </Pressable>
              {canRechargeCard(card) ? (
                <Pressable accessibilityRole="button" onPress={onRecharge} hitSlop={6} style={styles.linkButton}>
                  <Text style={[styles.link, textStyle]}>续充</Text>
                </Pressable>
              ) : null}
            </View>
            <Text numberOfLines={1} style={[styles.buyTime, textStyle]}>购买于 {buyTime}</Text>
          </View>
        )}
      </View>
      {showingSale || card.status === "ACTIVE" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={showingSale ? onPurchase : onUse}
          hitSlop={6}
          style={({ pressed }) => [styles.primaryButton, disabled && styles.disabled, pressed && styles.pressed]}
        >
          <Text style={styles.primaryButtonText}>{showingSale ? "购买" : "去使用"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // PC 卡面为 520 × 260，手机单列按同样比例缩放，避免背景裁切不同。
  card: {
    width: "100%", maxWidth: 520, aspectRatio: 2, alignSelf: "center",
    borderRadius: 10, borderWidth: 1, borderColor: colors.border,
    backgroundColor: "#2C3038", overflow: "hidden",
  },
  body: { flex: 1, paddingHorizontal: 12, paddingVertical: 16, gap: 8 },
  heading: { flexDirection: "row", alignItems: "center", paddingRight: 88, gap: 24 },
  name: { minWidth: 0, flexShrink: 1, fontFamily: SYSTEM_FONT, fontSize: 14, lineHeight: 20, fontWeight: "600" },
  discount: { paddingRight: 88, fontFamily: SYSTEM_FONT, fontSize: 13, lineHeight: 18 },
  linkButton: { flexShrink: 0 },
  link: { fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 18, textDecorationLine: "underline" },
  saleFooter: { marginTop: "auto", flexDirection: "row", alignItems: "baseline", gap: 2 },
  amount: { ...getDDinProStyle(700), fontSize: 16, lineHeight: 20, flexShrink: 1 },
  unit: { fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 18 },
  ownedFooter: { marginTop: "auto", flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 4 },
  balanceAndLinks: { flexDirection: "row", alignItems: "center", maxWidth: "100%", gap: 12 },
  balance: { flexShrink: 1, fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 18 },
  balanceAmount: { ...getDDinProStyle(700) },
  buyTime: { marginLeft: "auto", fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 18 },
  primaryButton: {
    position: "absolute", top: 16, right: 12, width: 72, height: 32,
    borderRadius: 16, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center",
  },
  primaryButtonText: { fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 20, fontWeight: "500", color: "#555555" },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
});
