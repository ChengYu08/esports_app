import { Couch24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { useEffect, useMemo, useState, type ComponentProps, type Ref, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { PrivateGiftSheet, type PrivateGiftSheetHandle } from "@/features/gift/components/PrivateGiftSheet";
import type { RoomGiftOrder, RoomGiftRecipient } from "@/features/gift/gift.api";
import { colors } from "@/shared/theme/tokens";
import { showToast } from "@/shared/ui/app-toast";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");

type VoiceRoomGiftPanelProps = Pick<ComponentProps<typeof PrivateGiftSheet>, "active" | "token" | "onClose" | "onRecharge"> & {
  ref?: Ref<PrivateGiftSheetHandle>;
  giftOriginRef?: Ref<View>;
  roomId: string;
  sender: RoomGiftRecipient;
  members: RoomGiftRecipient[];
  initialRecipientId?: string;
  bottomInset: number;
  onSendStart?: (order: RoomGiftOrder) => (() => void) | undefined;
  onSent: (order: RoomGiftOrder) => void;
};

export function VoiceRoomGiftPanel({
  ref, giftOriginRef, roomId, sender, members, initialRecipientId, bottomInset, active, token, onClose, onRecharge, onSendStart, onSent,
}: VoiceRoomGiftPanelProps) {
  const recipients = useMemo(() => {
    const unique = new Map<string, RoomGiftRecipient>();
    for (const member of members) {
      if (member.userId && member.userId !== "invite" && member.userId !== sender.userId && !unique.has(member.userId)) {
        unique.set(member.userId, member);
      }
    }
    return [...unique.values()];
  }, [members, sender.userId]);
  const [selection, setSelection] = useState<RoomGiftRecipient[] | null>(() => initialRecipientId
    ? recipients.filter((recipient) => recipient.userId === initialRecipientId)
    : recipients.length ? recipients : null);
  // 成员可能在面板打开后才同步到，首次有可选成员时保存默认全麦。
  if (selection === null && recipients.length) {
    setSelection(recipients);
  }
  const selected = selection === null
    ? recipients
    : recipients.filter((recipient) => selection.some((item) => item.userId === recipient.userId));
  const allSelected = recipients.length > 0 && selected.length === recipients.length;

  useEffect(() => {
    if (selection === null) {
      return;
    }
    const left = selection.filter((item) => !recipients.some(({ userId }) => userId === item.userId));
    if (!left.length) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      setSelection((previous) => previous?.filter((item) => recipients.some(({ userId }) => userId === item.userId)) ?? null);
      showToast(left.length === 1 ? `${left[0].nickname} 已离开房间` : `${left.length} 位收礼人已离开房间`);
    });
    return () => cancelAnimationFrame(frame);
  }, [recipients, selection]);

  function toggleRecipient(recipient: RoomGiftRecipient) {
    setSelection((previous) => {
      const current = previous ?? recipients;
      return current.some(({ userId }) => userId === recipient.userId)
        ? current.filter(({ userId }) => userId !== recipient.userId)
        : [...current, recipient];
    });
  }

  const recipientBar = (
    <View style={styles.recipientBar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.recipientList}>
        <RecipientOption label="全麦" selected={allSelected} disabled={!recipients.length} onPress={() => setSelection(allSelected ? [] : recipients)}>
          <View style={[styles.allIcon, allSelected && styles.allIconSelected]}>
            <Couch24Regular color={allSelected ? "#FFFFFF" : "#BBBBCC"} />
          </View>
        </RecipientOption>
        {recipients.map((recipient) => (
          <RecipientOption
            key={recipient.userId}
            label={recipient.nickname}
            selected={selected.some((item) => item.userId === recipient.userId)}
            showSelection={!allSelected}
            onPress={() => toggleRecipient(recipient)}
          >
            <Image
              style={styles.avatar}
              source={recipient.avatar ? { uri: recipient.avatar.startsWith("//") ? `https:${recipient.avatar}` : recipient.avatar } : defaultAvatar}
              contentFit="cover"
            />
          </RecipientOption>
        ))}
        {!recipients.length ? <Text style={styles.noRecipients}>暂无可赠送的成员</Text> : null}
      </ScrollView>
    </View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.keyboardAvoider}>
      <PrivateGiftSheet
        ref={ref}
        active={active}
        token={token}
        senderId={sender.userId}
        senderName={sender.nickname}
        onClose={onClose}
        onRecharge={onRecharge}
        room={{ roomId, source: initialRecipientId ? "ROOM_MEMBER_CARD" : "ROOM_BAR", senderAvatar: sender.avatar, recipients: selected, recipientBar, bottomInset, giftOriginRef, onSendStart, onSent }}
      />
    </KeyboardAvoidingView>
  );
}

function RecipientOption({
  label, selected, showSelection = true, disabled, onPress, children,
}: { label: string; selected: boolean; showSelection?: boolean; disabled?: boolean; onPress: () => void; children: ReactNode }) {
  const highlighted = selected && showSelection;
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress} style={styles.option}>
      <View style={[styles.avatarOutline, highlighted && styles.avatarSelected]}>
        {children}
      </View>
      <Text numberOfLines={1} style={[styles.nickname, highlighted && styles.nicknameSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  keyboardAvoider: { flexShrink: 1 },
  recipientBar: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#FFFFFF26" },
  recipientList: { paddingHorizontal: 16, paddingVertical: 12, alignItems: "center", gap: 7 },
  option: { width: 50, alignItems: "center", height: 42 },
  avatarOutline: {
    width: 40, height: 40, alignItems: "center", justifyContent: "center",
    borderRadius: 20, borderWidth: 1.5, borderColor: "transparent",
  },
  avatarSelected: { borderColor: colors.brand },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  allIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF19" },
  allIconSelected: { backgroundColor: colors.brand },
  nickname: {
    position: "absolute", bottom: 0, maxWidth: 50, paddingHorizontal: 5,
    borderRadius: 8, overflow: "hidden", backgroundColor: "#56565D",
    color: "#FFFFFF", fontSize: 9, lineHeight: 14,
  },
  nicknameSelected: { backgroundColor: colors.brand },
  noRecipients: { marginLeft: 6, color: "#A6A6AD", fontSize: 12 },
});
