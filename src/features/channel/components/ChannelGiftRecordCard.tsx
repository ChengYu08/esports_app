import { Gift20Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { formatServerDateTime } from "@/shared/time/server-date";
import type { ChannelGiftNotice } from "../channel-gift-feedback";

export function ChannelGiftRecordCard({ record }: { record: ChannelGiftNotice }) {
  const recipients = record.recipients.map(({ nickname }) => nickname).join("、");
  const iconUrl = record.gift.iconUrl || record.gift.staticResourceUrl;

  return (
    <View style={styles.record}>
      <Text style={styles.time}>{formatServerDateTime(record.sentAt)}</Text>
      <View style={styles.card}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.sender}>{record.sender.nickname}</Text>
        <Text style={styles.action}>送给</Text>
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.recipients}>{recipients}</Text>
        {/* 礼物与数量保持完整，长昵称只占剩余空间。 */}
        <View style={styles.gift}>
          {iconUrl ? (
            <Image source={iconUrl} contentFit="contain" style={styles.icon} accessibilityLabel={record.gift.name} />
          ) : (
            <View style={styles.icon} accessibilityLabel={record.gift.name}><Gift20Regular color="#FE1F4C" /></View>
          )}
          <Text style={styles.quantity}>×{record.quantity}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  record: { alignSelf: "flex-start", maxWidth: "100%", gap: 4, marginBottom: 16 },
  time: { color: "#FFFFFF80", fontSize: 12, lineHeight: 18 },
  card: { alignSelf: "flex-start", maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: "#FFFFFF14" },
  sender: { maxWidth: 104, minWidth: 0, flexShrink: 1, color: "#FE1F4C", fontSize: 14, lineHeight: 20 },
  action: { flexShrink: 0, color: "#FFF", fontSize: 14, lineHeight: 20 },
  recipients: { minWidth: 0, flexShrink: 1, color: "#FF6B86", fontSize: 14, lineHeight: 20 },
  gift: { flexDirection: "row", alignItems: "center", flexShrink: 0, gap: 2 },
  icon: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  quantity: { color: "#FE1F4C", fontSize: 18, lineHeight: 24, fontWeight: "700" },
});
