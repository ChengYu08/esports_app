import { useEffect, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { colors } from "@/shared/theme/tokens";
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
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [selectedKey]);

  if (cards.length === 0) {
    return null;
  }

  const twoOptions = cards.length === 1;
  // 仅调整展示顺序：已选卡紧跟账户钻石，其余卡保留原顺序。
  const selectedIndex = cards.findIndex((card) => String(card.userCardId) === selectedKey);
  const orderedCards = selectedIndex > 0
    ? [cards[selectedIndex], ...cards.slice(0, selectedIndex), ...cards.slice(selectedIndex + 1)]
    : cards;
  const paymentOptions = [
    { key: "DIAMOND", title: "账户钻石", card: null },
    ...orderedCards.map((card) => ({ key: String(card.userCardId), title: card.cardName, card })),
  ];
  const choices = paymentOptions.map(({ key, title, card }) => {
    const selected = selectedKey === key;
    const insufficient = card !== null && !isCardPaymentAvailable(card);
    const payable = card?.payableAmount ?? diamondPayableAmount;
    const summary = insufficient
      ? `余额 ${card.balance} · 需 ${card.payableAmount} 钻石`
      : payable == null ? undefined : `应付 ${payable} 钻石`;
    const accessibilityLabel = [title, insufficient ? "余额不足" : undefined, summary].filter(Boolean).join("，");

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
          pressed && styles.pressed,
        ]}
      >
        {card?.bgUrl && !insufficient ? (
          <CachedImage source={card.bgUrl} contentFit="cover" style={styles.artwork} />
        ) : null}
        <View style={styles.heading}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.title, insufficient && styles.mutedTitle]}>
            {title}
          </Text>
          <View style={[styles.radio, selected && styles.selectedRadio]}>
            {selected ? <View style={styles.radioDot} /> : null}
          </View>
        </View>
        {summary ? <Text style={styles.caption}>{summary}</Text> : null}
        {insufficient ? <Text style={styles.warning}>余额不足</Text> : null}
      </Pressable>
    );
  });

  return (
    <View style={styles.field}>
      <Text style={styles.label}>支付方式</Text>
      {twoOptions ? (
        <View style={styles.options}>{choices}</View>
      ) : (
        <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.options}>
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
    minHeight: 78,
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
  artwork: { position: "absolute", top: 0, bottom: 0, right: 0, width: "45%", opacity: 0.12 },
  heading: { flexDirection: "row", alignItems: "center", gap: 4 },
  title: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "600", color: colors.text },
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
  radioDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand },
  caption: { fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  warning: { fontSize: 11, lineHeight: 16, color: "#9D4D22" },
});
