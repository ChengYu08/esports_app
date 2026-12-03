import { ChevronRight16Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Defs, FeColorMatrix, Filter, Image as SvgImage } from "react-native-svg";
import { getDDinProStyle, SYSTEM_FONT } from "@/shared/theme/typography";
import { CachedImage } from "@/shared/ui/CachedImage";
import { canRechargeCard, diamond } from "./panxiang-card";
import type { PanxiangCard } from "./panxiang-card.api";
import { FALLBACK_CARD_PRIMARY, resolveCardButtonColors } from "./panxiang-card-color";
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
  const scale = Math.min(1, Math.max(1, availableWidth) / 343);
  const styles = useMemo(() => createCardStyles(scale), [scale]);
  const [cardSize, setCardSize] = useState({ width: 0, height: 0 });
  const sale = variant === "sale";
  const invalid = !sale && card.status === "INVALID";
  const configuredTextColor = invalid ? null : (/^#[0-9a-f]{6}$/i.test(card.textColor ?? "") ? card.textColor! : null);
  const color = configuredTextColor ?? "#FFFFFF";
  const imageUrl = card.bgUrl?.trim() ?? "";
  const imageSource = { uri: imageUrl, cacheKey: `panxiang-card-face:${imageUrl}` };
  const background = useQuery({
    queryKey: ["panxiang-card-dominant-color", imageUrl],
    queryFn: () => readCardBackgroundColor(imageSource),
    enabled: Boolean(imageUrl),
    staleTime: Infinity,
    retry: false,
  });

  const sampledButtonColor = background.data?.button;
  const buttonColors = resolveCardButtonColors({
    invalid,
    configuredTextColor,
    sampledButtonColor,
  });
  const maskColor = background.data?.mask;
  const textStyle = { color };
  // 卡片图片加载前的兜底底色（保留 tint 命名，避免 Fast Refresh 残留引用报错）
  const tint = sampledButtonColor ?? FALLBACK_CARD_PRIMARY;
  const intro = card.intro?.trim();
  const amount = diamond(sale ? card.price : card.balance);

  return (
    <View
      style={[styles.card, { backgroundColor: tint }]}
      onLayout={({ nativeEvent: { layout } }) => {
        setCardSize((current) => current.width === layout.width && current.height === layout.height
          ? current
          : { width: layout.width, height: layout.height });
      }}
    >
      {imageUrl ? (
        <>
          {invalid ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              {cardSize.width > 0 && cardSize.height > 0 ? (
                <Svg width={cardSize.width} height={cardSize.height} viewBox={`0 0 ${cardSize.width} ${cardSize.height}`}>
                  <Defs>
                    <Filter id="card-grayscale" x="0" y="0" width={cardSize.width} height={cardSize.height} filterUnits="userSpaceOnUse">
                      <FeColorMatrix type="saturate" values="0" />
                      <FeColorMatrix type="matrix" values="1.2 0 0 0 0 0 1.2 0 0 0 0 0 1.2 0 0 0 0 0 1 0" />
                    </Filter>
                  </Defs>
                  <SvgImage href={{ uri: imageUrl }} x="0" y="0" width={cardSize.width} height={cardSize.height} preserveAspectRatio="xMidYMid slice" filter="url(#card-grayscale)" />
                </Svg>
              ) : null}
            </View>
          ) : (
            <CachedImage source={imageSource} style={StyleSheet.absoluteFill} contentFit="cover" />
          )}
          {invalid || maskColor ? (
            <LinearGradient
              colors={invalid ? ["#00000080", "#00000080", "#00000000"] : [maskColor!, maskColor!, `${maskColor}00`]}
              locations={invalid ? [0, 0.19804, 1] : [0, 0.1539, 0.49803]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
        </>
      ) : (
        <LinearGradient
          colors={invalid ? ["#606060", "#303030"] : ["#5B6470", "#2C3038"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.name, titleFontLoaded && styles.titleFont, textStyle]}>
          {card.cardName}
        </Text>
        {invalid ? <View style={styles.invalidBadge}><Text style={styles.invalidText}>已失效</Text></View> : null}
      </View>
      <View style={styles.subtitle}>
        <DiscountText card={card} color={color} styles={styles} />
        {intro ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`查看${card.cardName}权益说明`} onPress={onIntro} hitSlop={{ top: 8, bottom: 8 }} style={({ pressed }) => [styles.benefit, pressed && styles.pressed]}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.detail, textStyle]}>说明</Text>
            <ChevronRight16Regular width={14 * scale} height={14 * scale} color={color} />
          </Pressable>
        ) : null}
      </View>
      {showClub && card.clubName ? <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.detail, textStyle]}>{card.clubName}</Text> : null}
      <View style={styles.main}>
        <View accessible accessibilityLabel={`${amount} 钻石`} style={styles.amountRow}>
          <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.amount, textStyle]}>{amount}</Text>
          <CachedImage source={DIAMOND_ICON} style={styles.diamond} contentFit="contain" />
        </View>
        <View style={styles.actions}>
          {sale ? (
            <CardAction label="购买" buttonBackground={buttonColors.background} buttonText={buttonColors.text} styles={styles} disabled={purchaseDisabled} onPress={onPurchase} />
          ) : (
            <>
              <CardAction label="明细" buttonBackground={buttonColors.background} buttonText={buttonColors.text} styles={styles} onPress={onRecords} />
              {canRechargeCard(card) ? <CardAction label="充值" buttonBackground={buttonColors.background} buttonText={buttonColors.text} styles={styles} onPress={onRecharge} /> : null}
              {showUse ? <CardAction label="使用" buttonBackground={buttonColors.background} buttonText={buttonColors.text} styles={styles} onPress={onUse} /> : null}
            </>
          )}
        </View>
      </View>
    </View>
  );
}

function CardAction({ label, buttonBackground, buttonText, styles, disabled = false, onPress }: {
  label: string;
  buttonBackground: string;
  buttonText: string;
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
        { backgroundColor: buttonBackground },
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.actionLabel, { color: buttonText }]}>{label}</Text>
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
      paddingHorizontal: 24 * scale,
      paddingTop: 19 * scale,
      paddingBottom: 20 * scale,
      overflow: "hidden",
    },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 8 * scale },
    name: { fontFamily: SYSTEM_FONT, fontSize: 24 * scale, lineHeight: 29 * scale, fontWeight: "700", flexShrink: 1 },
    titleFont: { fontFamily: PANXIANG_TITLE_FONT, fontWeight: "normal" },
    subtitle: { flexDirection: "row", alignItems: "center", gap: 8 * scale, marginTop: 4 * scale },
    detail: { fontFamily: SYSTEM_FONT, fontSize: 12 * scale, lineHeight: 18 * scale, flexShrink: 1 },
    benefit: { flexDirection: "row", alignItems: "center", gap: 2 },
    main: { marginTop: "auto", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 * scale },
    figure: { gap: 2 * scale },
    amountRow: { flexDirection: "row", alignItems: "center", gap: 2 * scale },
    amount: { ...getDDinProStyle(700), fontSize: 24 * scale, lineHeight: 26 * scale, flexShrink: 1 },
    diamond: { width: 18 * scale, height: 18 * scale },
    discountValue: { ...getDDinProStyle(700), fontSize: 15 * scale },
    actions: { flexDirection: "row", alignItems: "center", gap: 8 * scale },
    action: {
      minHeight: 26 * scale, borderRadius: 999, paddingHorizontal: 12 * scale, paddingVertical: 4 * scale,
      justifyContent: "center",
    },
    actionLabel: { fontFamily: SYSTEM_FONT, fontSize: 12 * scale, lineHeight: 18 * scale, fontWeight: "600" },
    invalidBadge: { borderRadius: 4, paddingHorizontal: 4, paddingVertical: 2, backgroundColor: "#FFFFFF" },
    invalidText: { color: "#000000", fontSize: 10 * scale, lineHeight: 14 * scale, fontWeight: "500" },
    disabled: { opacity: 0.55 },
    pressed: { opacity: 0.8 },
  });
}
