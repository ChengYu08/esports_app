import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { colors } from "@/shared/theme/tokens";
import { SYSTEM_FONT } from "@/shared/theme/typography";
import { CachedImage } from "@/shared/ui/CachedImage";
import { isCardPaymentAvailable, type CardPayment } from "./panxiang-card";

export function CardPaymentOptions({
  cards,
  diamondPayableAmount,
  selectedKey,
  disabled,
  onSelect,
}: {
  cards: CardPayment[];
  diamondPayableAmount?: number;
  selectedKey: string;
  disabled?: boolean;
  onSelect: (key: string) => void;
}) {
  if (cards.length === 0) {
    return null;
  }

  const twoOptions = cards.length === 1;
  // 账户钻石固定在前，卡片沿用传入顺序，切换选中项不移动卡片。
  const paymentOptions = [
    { key: "DIAMOND", title: "账户钻石", card: null },
    ...cards.map((card) => ({ key: String(card.userCardId), title: card.cardName, card })),
  ];
  const choices = paymentOptions.map(({ key, title, card }) => {
    const selected = selectedKey === key;
    const insufficient = card !== null && !isCardPaymentAvailable(card);
    const artwork = !insufficient ? card?.bgUrl : undefined;
    const artworkTextStyle = artwork ? styles.artworkText : undefined;
    const discount = card?.discountText?.trim();
    const balance = card ? `余额 ${card.balance} 钻石` : undefined;
    const summary = card === null && diamondPayableAmount != null ? `应付 ${diamondPayableAmount} 钻石` : undefined;
    const accessibilityLabel = [title, discount, balance, summary, insufficient ? "余额不足" : undefined].filter(Boolean).join("，");

    return (
      <Pressable
        key={key}
        accessibilityRole="radio"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: selected, disabled: disabled || insufficient }}
        disabled={disabled || insufficient}
        onPress={() => onSelect(key)}
        style={({ pressed }) => [
          styles.option,
          twoOptions ? styles.fillOption : styles.scrollOption,
          insufficient && styles.unavailable,
          selected && styles.selected,
          artwork && styles.artworkOption,
          pressed && styles.pressed,
        ]}
      >
        {artwork ? (
          <>
            <CachedImage source={artwork} contentFit="cover" contentPosition="center" style={styles.artwork} />
            <View pointerEvents="none" style={[styles.artwork, styles.artworkMask]} />
          </>
        ) : null}
        <View style={styles.heading}>
          <Text numberOfLines={1} adjustsFontSizeToFit={card === null} minimumFontScale={0.85} style={[styles.title, card && styles.cardTitle, insufficient && styles.mutedTitle, artworkTextStyle]}>
            {title}
          </Text>
          <View style={[styles.radio, artwork && styles.artworkRadio, selected && styles.selectedRadio]}>
            {selected ? <View style={styles.radioDot} /> : null}
          </View>
        </View>
        {discount ? <Text numberOfLines={1} style={[styles.caption, styles.cardCaption, artworkTextStyle]}>{discount}</Text> : null}
        {balance ? <Text numberOfLines={1} style={[styles.caption, styles.cardCaption, styles.cardBalance, artworkTextStyle]}>{balance}</Text> : null}
        {summary ? <Text numberOfLines={1} style={styles.caption}>{summary}</Text> : null}
        {insufficient ? <Text numberOfLines={1} style={[styles.warning, styles.cardWarning]}>余额不足</Text> : null}
      </Pressable>
    );
  });

  return (
    <View style={styles.field}>
      <Text style={styles.label}>支付方式</Text>
      {twoOptions ? (
        <View style={styles.options}>{choices}</View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.options}>
          {choices}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8, paddingVertical: 8 },
  label: { fontSize: 14, color: colors.textSecondary },
  options: { flexDirection: "row", gap: 8 },
  option: {
    // 预留余额不足提示的空间，切换数量时所有支付卡片保持等高。
    height: 84,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  fillOption: { flex: 1, minWidth: 0 },
  scrollOption: { width: 156, flexShrink: 0 },
  selected: { borderColor: colors.brand, backgroundColor: "#FFF3F6" },
  unavailable: { backgroundColor: "#F6F7F8" },
  pressed: { opacity: 0.8 },
  artworkOption: { backgroundColor: "#2C3038" },
  artwork: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
  artworkMask: { backgroundColor: "rgba(0, 0, 0, 0.3)" },
  artworkText: { color: "#FFFFFF" },
  heading: { flexDirection: "row", alignItems: "center", gap: 4 },
  title: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "600", color: colors.text },
  cardTitle: { fontFamily: SYSTEM_FONT, fontSize: 12, lineHeight: 16 },
  mutedTitle: { color: colors.textSecondary },
  radio: {
    width: 14,
    height: 14,
    borderWidth: 1,
    borderColor: "#C6C7CC",
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  selectedRadio: { borderColor: colors.brand },
  artworkRadio: { backgroundColor: colors.surface },
  radioDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand },
  caption: { fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  cardCaption: { fontFamily: SYSTEM_FONT, fontSize: 11, lineHeight: 14, fontWeight: "400" },
  cardBalance: { lineHeight: 12 },
  warning: { fontSize: 11, lineHeight: 16, color: "#9D4D22" },
  cardWarning: { fontFamily: SYSTEM_FONT, fontSize: 10, lineHeight: 11, fontWeight: "400" },
});
