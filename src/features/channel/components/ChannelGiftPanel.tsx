import { Couch24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { useEffect, useState, type Ref } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, type View as NativeView } from "react-native";

import { PrivateGiftSheet, type PrivateGiftSheetHandle } from "@/features/gift/components/PrivateGiftSheet";
import type { RoomGiftOrder, RoomGiftRecipient } from "@/features/gift/gift.api";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { showToast } from "@/shared/ui/app-toast";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const accent = "#FE1F4C";

type Props = {
  ref: Ref<PrivateGiftSheetHandle>;
  giftOriginRef: Ref<NativeView>;
  roomId: string;
  sender: RoomGiftRecipient;
  micRecipients: RoomGiftRecipient[];
  memberIds: ReadonlySet<string>;
  initialRecipient?: RoomGiftRecipient;
  initialRecipientOnMic: boolean;
  active: boolean;
  token: string;
  onClose: () => void;
  onRecharge: () => void;
  onSendStart?: (order: RoomGiftOrder) => (() => void) | undefined;
  onSent: (order: RoomGiftOrder) => void;
};

export function ChannelGiftPanel({
  ref, giftOriginRef, roomId, sender, micRecipients, memberIds, initialRecipient, initialRecipientOnMic,
  active, token, onClose, onRecharge, onSendStart, onSent,
}: Props) {
  // 全麦只选点击当下的麦位，后续新上麦的成员需要手动加入。
  const [selectedIds, setSelectedIds] = useState(() => initialRecipient
    ? [initialRecipient.userId]
    : micRecipients.map(({ userId }) => userId));
  const [offMicRecipient, setOffMicRecipient] = useState(() => initialRecipientOnMic ? undefined : initialRecipient);
  const [memberLeft, setMemberLeft] = useState(false);
  const offMic = offMicRecipient && memberIds.has(offMicRecipient.userId)
    && !micRecipients.some(({ userId }) => userId === offMicRecipient.userId) ? offMicRecipient : undefined;
  const validIds = new Set([...micRecipients.map(({ userId }) => userId), ...(offMic ? [offMic.userId] : [])]);
  const selectedMic = micRecipients.filter(({ userId }) => selectedIds.includes(userId));
  const recipients = offMic && selectedIds.includes(offMic.userId) ? [offMic, ...selectedMic] : selectedMic;
  const fullMic = micRecipients.length > 0 && selectedMic.length === micRecipients.length;
  const removed = selectedIds.filter((id) => !validIds.has(id));
  const removedKey = removed.join(",");
  const memberDeparted = removed.some((id) => !memberIds.has(id));
  const joinedMic = Boolean(offMicRecipient && micRecipients.some(({ userId }) => userId === offMicRecipient.userId));
  const offMicId = offMicRecipient?.userId;

  useEffect(() => {
    if (!removedKey && !joinedMic) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      if (removedKey) {
        const ids = new Set(removedKey.split(","));
        setSelectedIds((current) => current.filter((id) => !ids.has(id)));
        if (memberDeparted) {
          setMemberLeft(true);
        } else {
          showToast("收礼成员已下麦，请重新确认赠送对象");
        }
      }
      if (joinedMic || (offMicId && removedKey.split(",").includes(offMicId))) {
        setOffMicRecipient(undefined);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [joinedMic, memberDeparted, offMicId, removedKey]);

  function toggleRecipient(id: string) {
    setSelectedIds((current) => current.includes(id)
      ? current.filter((userId) => userId !== id)
      : [...current, id]);
    if (id === offMic?.userId) {
      setOffMicRecipient(undefined);
    }
  }

  function toggleFullMic() {
    setSelectedIds([
      ...(offMic && selectedIds.includes(offMic.userId) ? [offMic.userId] : []),
      ...(fullMic ? [] : micRecipients.map(({ userId }) => userId)),
    ]);
  }

  const recipientBar = (
    <View style={styles.recipientBar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.recipientList}>
        {offMic ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={offMic.nickname}
            accessibilityState={{ checked: true }}
            onPress={() => toggleRecipient(offMic.userId)}
            style={styles.offMic}
          >
            <RecipientAvatar recipient={offMic} compact />
            <Text numberOfLines={1} style={styles.offMicName}>{offMic.nickname}</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel="全麦"
          accessibilityState={{ checked: fullMic, disabled: !micRecipients.length }}
          disabled={!micRecipients.length}
          onPress={toggleFullMic}
          style={styles.recipient}
        >
          <View style={[styles.avatarRing, fullMic && styles.selectedRing]}>
            <View style={[styles.fullMicIcon, fullMic && styles.selectedIcon]}><Couch24Regular color="#FFF" /></View>
          </View>
          <Text style={[styles.recipientName, fullMic && styles.selectedName]}>全麦</Text>
        </Pressable>
        {micRecipients.map((member) => {
          const selected = selectedIds.includes(member.userId);
          return (
            <Pressable
              key={member.userId}
              accessibilityRole="checkbox"
              accessibilityLabel={member.nickname}
              accessibilityState={{ checked: selected }}
              onPress={() => toggleRecipient(member.userId)}
              style={styles.recipient}
            >
              <View style={[styles.avatarRing, selected && !fullMic && styles.selectedRing]}>
                <RecipientAvatar recipient={member} />
              </View>
              <Text numberOfLines={1} style={[styles.recipientName, selected && !fullMic && styles.selectedName]}>{member.nickname}</Text>
            </Pressable>
          );
        })}
        {!offMic && !micRecipients.length ? <Text style={styles.empty}>暂无可赠送的成员</Text> : null}
      </ScrollView>
    </View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.panel}>
      <PrivateGiftSheet
        ref={ref}
        active={active && !memberLeft && !memberDeparted}
        token={token}
        senderId={sender.userId}
        senderName={sender.nickname}
        onClose={onClose}
        onRecharge={onRecharge}
        room={{ roomId, source: initialRecipient ? "ROOM_MEMBER_CARD" : "ROOM_BAR", channel: true, senderAvatar: sender.avatar, recipients, recipientBar, bottomInset: 0, giftOriginRef, onSendStart, onSent }}
      />
      <AppPrompt
        visible={active && memberLeft}
        title="成员已离房"
        message="成员已离开房间，请重新确认赠送对象"
        confirmText="确认"
        cancelText="取消"
        onConfirm={() => setMemberLeft(false)}
        onCancel={onClose}
      />
    </KeyboardAvoidingView>
  );
}

function RecipientAvatar({ recipient, compact }: { recipient: RoomGiftRecipient; compact?: boolean }) {
  return <Image source={recipient.avatar ? { uri: recipient.avatar } : defaultAvatar} style={compact ? styles.compactAvatar : styles.avatar} contentFit="cover" />;
}

const styles = StyleSheet.create({
  panel: { flexShrink: 1 },
  recipientBar: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#FFFFFF26" },
  recipientList: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 8, alignItems: "center" },
  recipient: { width: 49, alignItems: "center" },
  avatarRing: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 19, borderWidth: 1, borderColor: "transparent" },
  selectedRing: { borderColor: accent },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  fullMicIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#FFFFFF20", alignItems: "center", justifyContent: "center" },
  selectedIcon: { backgroundColor: accent },
  recipientName: { color: "#FFF", fontSize: 10, lineHeight: 14, paddingHorizontal: 4, borderRadius: 7, overflow: "hidden", backgroundColor: "#62636A", marginTop: -7, maxWidth: 49 },
  selectedName: { backgroundColor: accent },
  offMic: { flexDirection: "row", maxWidth: 116, alignItems: "center", borderRadius: 17, borderWidth: 1, borderColor: accent, padding: 3, paddingRight: 8, gap: 4 },
  offMicName: { color: "#FFF", fontSize: 11, lineHeight: 16, flexShrink: 1 },
  compactAvatar: { width: 24, height: 24, borderRadius: 12 },
  empty: { color: "#A6A6AD", fontSize: 12, lineHeight: 18 },
});
