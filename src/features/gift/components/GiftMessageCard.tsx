import { Gift24Regular } from "@fluentui/react-native-icons";
import { StyleSheet, Text, View } from "react-native";

import type { GiftChatMessage } from "@/features/message/chat-message";
import { colors } from "@/shared/theme/tokens";
import { CachedImage } from "@/shared/ui/CachedImage";

export function GiftMessageCard({ message }: { message: GiftChatMessage }) {
  const { senderName, receiverName, giftName, iconUrl, iconAsset, quantity } = message;
  const imageSource = iconAsset ?? (iconUrl ? { uri: iconUrl } : undefined);
  return (
    <View style={styles.row}>
      <View accessible accessibilityLabel={`${senderName}送给${receiverName}${quantity}份${giftName}`} style={styles.card}>
        <Text numberOfLines={1} style={[styles.name, styles.sender]}>{senderName}</Text>
        <Text style={styles.verb}>送给</Text>
        <Text numberOfLines={1} style={[styles.name, styles.receiver]}>{receiverName}</Text>
        {imageSource ? (
          <CachedImage contentFit="contain" source={imageSource} style={styles.image} />
        ) : (
          <Gift24Regular color={colors.brand} />
        )}
        <Text style={styles.quantity}>× {quantity}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: "center", paddingHorizontal: 16, paddingVertical: 8 },
  card: {
    maxWidth: "100%",
    minHeight: 44,
    paddingVertical: 8,
    paddingHorizontal: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 8,
    backgroundColor: colors.surface,
  },
  name: { flexShrink: 1, minWidth: 16, fontSize: 14, lineHeight: 22 },
  sender: { color: colors.brand },
  receiver: { color: "#FF6482" },
  verb: { color: colors.text, fontSize: 14, lineHeight: 22 },
  image: { width: 28, height: 28 },
  quantity: { color: colors.brand, fontSize: 14, lineHeight: 22, fontWeight: "600" },
});
