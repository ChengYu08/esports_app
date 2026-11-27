import { Couch24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { useEffect, useState, type Ref } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, type View as NativeView } from "react-native";

import { PrivateGiftSheet, type PrivateGiftSheetHandle } from "@/features/gift/components/PrivateGiftSheet";
import type { RoomGiftOrder, RoomGiftRecipient, ShopGift } from "@/features/gift/gift.api";
import { AppPrompt } from "@/shared/ui/AppPrompt";
import { showToast } from "@/shared/ui/app-toast";
import { channelGiftRecipients, MAX_CHANNEL_GIFT_RECIPIENTS, toggleChannelGiftMicGroup } from "../channel-gift-recipients";

const defaultAvatar = require("../../../../assets/images/avatar_default.webp");
const accent = "#FE1F4C";

type Props = {
  ref: Ref<PrivateGiftSheetHandle>;
  giftOriginRef: Ref<NativeView>;
  roomId: string;
  roomVersion: string;
  sender: RoomGiftRecipient;
  micRecipients: RoomGiftRecipient[];
  members: RoomGiftRecipient[];
  initialRecipient?: RoomGiftRecipient;
  visible: boolean;
  active: boolean;
  token: string;
  onClose: () => void;
  onRecharge: () => void;
  onSendStart?: (order: RoomGiftOrder) => (() => void) | undefined;
  onPrepare?: (gift?: ShopGift) => void;
  onSent: (order: RoomGiftOrder) => void;
};

export function ChannelGiftPanel({
  ref, giftOriginRef, roomId, roomVersion, sender, micRecipients, members, initialRecipient,
  visible, active, token, onClose, onRecharge, onSendStart, onSent, onPrepare,
}: Props) {
  // 工具栏默认不选人；成员卡入口追加选中本人，关闭面板后保留已有选择。
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [memberLeft, setMemberLeft] = useState(false);
  const people = channelGiftRecipients(members, micRecipients, sender.userId);
  const validIds = new Set(people.map(({ userId }) => userId));
  const micIds = [...new Set(micRecipients.map(({ userId }) => userId))].filter((id) => validIds.has(id));
  const recipients = people.filter(({ userId }) => selectedIds.includes(userId));
  const fullMic = micIds.length > 0 && micIds.every((id) => selectedIds.includes(id));
  const removed = selectedIds.filter((id) => !validIds.has(id));
  const removedKey = removed.join(",");

  useEffect(() => {
    if (!initialRecipient || initialRecipient.userId === sender.userId) {
      return;
    }
    // 成员卡请求属于外部入口事件，不在渲染阶段改写选择。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedIds((current) => current.includes(initialRecipient.userId) || current.length >= MAX_CHANNEL_GIFT_RECIPIENTS
      ? current : [...current, initialRecipient.userId]);
  }, [initialRecipient, sender.userId]);

  useEffect(() => {
    if (!removedKey) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      const ids = new Set(removedKey.split(","));
      setSelectedIds((current) => current.filter((id) => !ids.has(id)));
      setMemberLeft(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [removedKey]);

  function toggleRecipient(id: string) {
    if (!selectedIds.includes(id) && selectedIds.length >= MAX_CHANNEL_GIFT_RECIPIENTS) {
      showToast("单次最多赠送100人");
      return;
    }
    setSelectedIds((current) => current.includes(id)
      ? current.filter((userId) => userId !== id)
      : [...current, id]);
  }

  function toggleFullMic() {
    if (micIds.length > MAX_CHANNEL_GIFT_RECIPIENTS) {
      showToast("单次最多赠送100人");
      return;
    }
    setSelectedIds(toggleChannelGiftMicGroup(selectedIds, micIds));
  }

  const recipientBar = (
    <View style={styles.recipientBar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.recipientList}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel="全部麦序"
          accessibilityState={{ checked: fullMic, disabled: !micIds.length }}
          disabled={!micIds.length}
          onPress={toggleFullMic}
          style={styles.recipient}
        >
          <View style={[styles.avatarRing, fullMic && styles.selectedRing]}>
            <View style={[styles.fullMicIcon, fullMic && styles.selectedIcon]}><Couch24Regular color="#FFF" /></View>
          </View>
          <Text style={[styles.recipientName, fullMic && styles.selectedName]}>全部麦序</Text>
        </Pressable>
        {people.map((member) => {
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
              <View style={[styles.avatarRing, selected && styles.selectedRing]}>
                <RecipientAvatar recipient={member} />
              </View>
              <Text numberOfLines={1} style={[styles.recipientName, selected && styles.selectedName]}>{member.nickname}</Text>
            </Pressable>
          );
        })}
        {!people.length ? <Text style={styles.empty}>暂无可赠送的成员</Text> : null}
      </ScrollView>
    </View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.panel, !visible && styles.hidden]}>
      <PrivateGiftSheet
        ref={ref}
        active={active && !memberLeft && !removedKey}
        token={token}
        senderId={sender.userId}
        senderName={sender.nickname}
        onClose={onClose}
        onRecharge={onRecharge}
        room={{ roomId, roomVersion, source: initialRecipient ? "ROOM_MEMBER_CARD" : "ROOM_BAR", channel: true, senderAvatar: sender.avatar, recipients, recipientBar, bottomInset: 0, giftOriginRef, onSendStart, onSent, onPrepare }}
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

function RecipientAvatar({ recipient }: { recipient: RoomGiftRecipient }) {
  return <Image source={recipient.avatar ? { uri: recipient.avatar } : defaultAvatar} style={styles.avatar} contentFit="cover" />;
}

const styles = StyleSheet.create({
  panel: { flexShrink: 1 },
  hidden: { display: "none" },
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
  empty: { color: "#A6A6AD", fontSize: 12, lineHeight: 18 },
});
