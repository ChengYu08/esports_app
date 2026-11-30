import { ChevronRight16Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getDDinProStyle, SYSTEM_FONT } from "@/shared/theme/typography";
import { CachedImage } from "@/shared/ui/CachedImage";
import { canRechargeCard, cardTextColor, diamond } from "./panxiang-card";
import type { PanxiangCard } from "./panxiang-card.api";
import { FALLBACK_CARD_PRIMARY } from "./panxiang-card-color";
import { readCardBackgroundColor } from "./read-card-background-color";

export const PANXIANG_TITLE_FONT = "AlimamaShuHeiTi-Bold";

const DIAMOND_ICON = require("../../../assets/panxiang-card/diamond.png");
const MAX_FONT_SCALE = 1.2;

type Props = {
  card: PanxiangCard;
  availableWidth: number;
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

type CardStyles = ReturnType<typeof createCardStyles>;

function DiscountText({ card, color, styles }: { card: PanxiangCard; color: string; styles: CardStyles }) {
  const text = card.discountText?.trim() || (card.discountRate != null ? `下单享受${card.discountRate}折优惠` : "订单折扣");
  const rawRate = String(card.discountRate ?? "").trim();
  const numericRate = Number(rawRate);
  let rate = rawRate;
  if (rawRate && !text.includes(rawRate) && Number.isFinite(numericRate)) {
    rate = String(numericRate);
  }
  const index = rate ? text.indexOf(rate) : -1;

  return (
    <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.detail, { color }]}>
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
  card, availableWidth, variant, titleFontLoaded, showUse, showClub, purchaseDisabled,
  onIntro, onPurchase, onRecords, onRecharge, onUse,
}: Props) {
  const scale = Math.min(1, Math.max(1, availableWidth) / 400);
  const styles = useMemo(() => createCardStyles(scale), [scale]);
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
      <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.name, titleFontLoaded && styles.titleFont, textStyle]}>
        {card.cardName}
      </Text>
      {showClub && card.clubName ? (
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.detail, textStyle]}>{card.clubName}</Text>
      ) : null}
      {buyTime || intro ? (
        <View style={styles.subtitle}>
          {buyTime ? <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.detail, textStyle]}>购买于 {buyTime}</Text> : null}
          {intro ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`查看${card.cardName}权益说明`}
              onPress={onIntro}
              hitSlop={{ top: 8, bottom: 8 }}
              style={({ pressed }) => [styles.benefit, pressed && styles.pressed]}
            >
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.detail, textStyle]}>权益说明</Text>
              <ChevronRight16Regular width={14 * scale} height={14 * scale} color={color} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={styles.main}>
        <View style={styles.figure}>
          {sale ? null : <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.detail, textStyle]}>余额</Text>}
          <View accessible accessibilityLabel={`${amount} 钻石`} style={styles.amountRow}>
            <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.amount, textStyle]}>{amount}</Text>
            <CachedImage source={DIAMOND_ICON} style={styles.diamond} contentFit="contain" />
          </View>
          {sale ? <DiscountText card={card} color={color} styles={styles} /> : null}
        </View>
        <View style={styles.actions}>
          {sale ? (
            <CardAction label="立即购买" color={color} tint={tint} styles={styles} disabled={purchaseDisabled} onPress={onPurchase} />
          ) : (
            <>
              {showUse ? (
                <CardAction label="立即使用" color={color} tint={tint} styles={styles} onPress={onUse} />
              ) : null}
              {invalid ? (
                <View style={styles.invalidBadge}>
                  <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.actionLabel, styles.invalidText]}>已失效</Text>
                </View>
              ) : null}
              {canRechargeCard(card) ? <CardAction label="充值" color={color} tint={tint} styles={styles} onPress={onRecharge} /> : null}
              <CardAction label="明细" color={color} tint={tint} styles={styles} onPress={onRecords} />
              {invalid && card.invalidReason ? (
                <Text numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.detail, textStyle]}>{card.invalidReason}</Text>
              ) : null}
            </>
          )}
        </View>
      </View>
    </View>
  );
}

function CardAction({ label, color, tint, styles, disabled = false, onPress }: {
  label: string;
  color: string;
  tint: string;
  styles: CardStyles;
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
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.actionLabel, { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

function createCardStyles(scale: number) {
  return StyleSheet.create({
    card: {
      width: "100%",
      maxWidth: 520,
      aspectRatio: 2,
      alignSelf: "center",
      borderRadius: 24 * scale,
      paddingHorizontal: 20 * scale,
      paddingVertical: 14 * scale,
      overflow: "hidden",
    },
    name: { fontFamily: SYSTEM_FONT, fontSize: 27 * scale, lineHeight: 30 * scale, fontWeight: "700" },
    titleFont: { fontFamily: PANXIANG_TITLE_FONT, fontWeight: "normal" },
    subtitle: { flexDirection: "row", alignItems: "center", gap: 10 * scale, marginTop: 2 * scale },
    detail: { fontFamily: SYSTEM_FONT, fontSize: 13 * scale, lineHeight: 16 * scale, flexShrink: 1 },
    benefit: { flexDirection: "row", alignItems: "center", gap: 2 },
    main: { marginTop: "auto", paddingTop: 6 * scale, gap: 7 * scale },
    figure: { gap: 2 * scale },
    amountRow: { flexDirection: "row", alignItems: "center", gap: 5 * scale },
    amount: { ...getDDinProStyle(700), fontSize: 28 * scale, lineHeight: 29 * scale, flexShrink: 1 },
    diamond: { width: 18 * scale, height: 18 * scale },
    discountValue: { ...getDDinProStyle(700), fontSize: 15 * scale },
    actions: { flexDirection: "row", alignItems: "center", gap: 8 * scale },
    action: {
      minHeight: 32 * scale, borderRadius: 999, paddingHorizontal: 14 * scale, paddingVertical: 5 * scale,
      justifyContent: "center",
    },
    actionLabel: { fontFamily: SYSTEM_FONT, fontSize: 13 * scale, lineHeight: 18 * scale, fontWeight: "600" },
    invalidBadge: {
      minHeight: 32 * scale, borderRadius: 999, paddingHorizontal: 14 * scale, justifyContent: "center",
      backgroundColor: "rgba(0, 0, 0, 0.48)",
    },
    invalidText: { color: "#FFFFFF" },
    disabled: { opacity: 0.55 },
    pressed: { opacity: 0.8 },
  });
}
