import { ChevronRight16Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getDDinProStyle, SYSTEM_FONT } from "@/shared/theme/typography";
import { CachedImage } from "@/shared/ui/CachedImage";
import { canRechargeCard, cardTextColor, diamond } from "./panxiang-card";
import type { PanxiangCard } from "./panxiang-card.api";
import { FALLBACK_CARD_PRIMARY } from "./panxiang-card-color";
import { readCardBackgroundColor } from "./read-card-background-color";

export const PANXIANG_TITLE_FONT = "AlimamaShuHeiTi-Bold";

const DIAMOND_ICON = require("../../../assets/panxiang-card/diamond.png");

type Props = {
  card: PanxiangCard;
  variant: "sale" | "owned";
  titleFontLoaded: boolean;
  showUse: boolean;
  showClub: boolean;
  purchaseDisabled: boolean;
  onIntro: () => void;
  onPurchase: () => void;
  onRecords: () => void;
  onRecharge: () => void;
  onUse: () => void;
};

function DiscountText({ card, color }: { card: PanxiangCard; color: string }) {
  const text = card.discountText?.trim() || (card.discountRate != null ? `下单享受${card.discountRate}折优惠` : "订单折扣");
  const rawRate = String(card.discountRate ?? "").trim();
  const numericRate = Number(rawRate);
  let rate = rawRate;
  if (rawRate && !text.includes(rawRate) && Number.isFinite(numericRate)) {
    rate = String(numericRate);
  }
  const index = rate ? text.indexOf(rate) : -1;

  return (
    <Text numberOfLines={1} style={[styles.detail, { color }]}>
      {index < 0 ? text : (
        <>
          {text.slice(0, index)}
          <Text style={styles.discountValue}>{rate}</Text>
          {text.slice(index + rate.length)}
        </>
      )}
    </Text>
  );
}

export function PanxiangCardFace({
  card, variant, titleFontLoaded, showUse, showClub, purchaseDisabled,
  onIntro, onPurchase, onRecords, onRecharge, onUse,
}: Props) {
  const sale = variant === "sale";
  const invalid = !sale && card.status === "INVALID";
  const color = cardTextColor(card.textColor);
  const imageUrl = card.bgUrl?.trim() ?? "";
  const imageSource = { uri: imageUrl, cacheKey: `panxiang-card-face:${imageUrl}` };
  const background = useQuery({
    queryKey: ["panxiang-card-dominant-color", imageUrl],
    queryFn: () => readCardBackgroundColor(imageSource),
    enabled: Boolean(imageUrl),
    staleTime: Infinity,
    retry: false,
  });

  const tint = background.data ?? FALLBACK_CARD_PRIMARY;
  const textStyle = { color };
  const buyTime = !sale && card.buyTime?.slice(0, 10).replace(/-/g, "/");
  const intro = card.intro?.trim();
  const amount = diamond(sale ? card.price : card.balance);

  return (
    <View style={[styles.card, { backgroundColor: tint }]}>
      {imageUrl ? (
        <>
          <CachedImage
            source={imageSource}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
          <LinearGradient
            colors={[tint, tint, `${tint}00`]}
            locations={[0, 0.154, 0.698]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </>
      ) : (
        <LinearGradient
          colors={["#5B6470", "#2C3038"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <Text accessibilityRole="header" numberOfLines={1} style={[styles.name, titleFontLoaded && styles.titleFont, textStyle]}>
        {card.cardName}
      </Text>
      {showClub && card.clubName ? <Text numberOfLines={1} style={[styles.detail, textStyle]}>{card.clubName}</Text> : null}
      {buyTime || intro ? (
        <View style={styles.subtitle}>
          {buyTime ? <Text numberOfLines={1} style={[styles.detail, textStyle]}>购买于 {buyTime}</Text> : null}
          {intro ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`查看${card.cardName}权益说明`}
              onPress={onIntro}
              hitSlop={{ top: 8, bottom: 8 }}
              style={({ pressed }) => [styles.benefit, pressed && styles.pressed]}
            >
              <Text style={[styles.detail, textStyle]}>权益说明</Text>
              <ChevronRight16Regular width={14} height={14} color={color} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={styles.main}>
        <View style={styles.figure}>
          {sale ? null : <Text style={[styles.detail, textStyle]}>余额</Text>}
          <View accessible accessibilityLabel={`${amount} 钻石`} style={styles.amountRow}>
            <Text numberOfLines={1} style={[styles.amount, textStyle]}>{amount}</Text>
            <CachedImage source={DIAMOND_ICON} style={styles.diamond} contentFit="contain" />
          </View>
          {sale ? <DiscountText card={card} color={color} /> : null}
        </View>
        <View style={styles.actions}>
          {sale ? (
            <CardAction label="立即购买" color={color} tint={tint} disabled={purchaseDisabled} onPress={onPurchase} />
          ) : (
            <>
              {showUse ? (
                <CardAction label="立即使用" color={color} tint={tint} onPress={onUse} />
              ) : null}
              {invalid ? (
                <View style={styles.invalidBadge}>
                  <Text style={[styles.actionLabel, styles.invalidText]}>已失效</Text>
                </View>
              ) : null}
              {canRechargeCard(card) ? <CardAction label="充值" color={color} tint={tint} onPress={onRecharge} /> : null}
              <CardAction label="明细" color={color} tint={tint} onPress={onRecords} />
            </>
          )}
        </View>
        {invalid && card.invalidReason ? (
          <Text numberOfLines={2} style={[styles.detail, textStyle]}>{card.invalidReason}</Text>
        ) : null}
      </View>
    </View>
  );
}

function CardAction({ label, color, tint, disabled = false, onPress }: {
  label: string;
  color: string;
  tint: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [
        styles.action,
        { backgroundColor: color },
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.actionLabel, { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    maxWidth: 520,
    minHeight: 204,
    alignSelf: "center",
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 20,
    overflow: "hidden",
  },
  name: { fontFamily: SYSTEM_FONT, fontSize: 26, lineHeight: 32, fontWeight: "700" },
  titleFont: { fontFamily: PANXIANG_TITLE_FONT, fontWeight: "normal" },
  subtitle: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10, rowGap: 4, marginTop: 3 },
  detail: { fontFamily: SYSTEM_FONT, fontSize: 13, lineHeight: 19, flexShrink: 1 },
  benefit: { flexDirection: "row", alignItems: "center", gap: 2 },
  main: { marginTop: "auto", paddingTop: 12, gap: 8 },
  figure: { gap: 2 },
  amountRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  amount: { ...getDDinProStyle(700), fontSize: 28, lineHeight: 30, flexShrink: 1 },
  diamond: { width: 18, height: 18 },
  discountValue: { ...getDDinProStyle(700), fontSize: 15 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  action: { minHeight: 36, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, justifyContent: "center" },
  actionLabel: { fontFamily: SYSTEM_FONT, fontSize: 13, lineHeight: 20, fontWeight: "600" },
  invalidBadge: { minHeight: 36, borderRadius: 999, paddingHorizontal: 14, justifyContent: "center", backgroundColor: "rgba(0, 0, 0, 0.48)" },
  invalidText: { color: "#FFFFFF" },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.8 },
});
