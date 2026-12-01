import { Couch24Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { useEffect, useRef, useState, type Ref } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, type View as NativeView } from "react-native";

import { GiftRecipientLeftPrompt } from "@/features/gift/components/GiftRecipientLeftPrompt";
import { PrivateGiftSheet, type PrivateGiftSheetHandle } from "@/features/gift/components/PrivateGiftSheet";
import type { RoomGiftOrder, RoomGiftRecipient, ShopGift } from "@/features/gift/gift.api";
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
  initialRecipientOnMic?: boolean;
  visible: boolean;
  active: boolean;
  token: string;
  onClose: () => void;
  onRecharge: () => void;
  onSendStart?: (order: RoomGiftOrder) => (() => void) | undefined;
  onPrepare?: (gift?: ShopGift) => void;
  onSent: (order: RoomGiftOrder) => void;
  onPendingOrders?: (orders: RoomGiftOrder[]) => void;
};

export function ChannelGiftPanel({
  ref, giftOriginRef, roomId, roomVersion, sender, micRecipients, members, initialRecipient, initialRecipientOnMic,
  visible, active, token, onClose, onRecharge, onSendStart, onSent, onPrepare, onPendingOrders,
}: Props) {
  // 工具栏默认不选人；成员卡入口追加选中本人，关闭面板后保留已有选择。
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [memberLeft, setMemberLeft] = useState(false);
  if (!visible && memberLeft) {
    setMemberLeft(false);
  }
  const presetId = initialRecipient?.userId;
  const previousPresetId = useRef(presetId);
  // 麦位快照可能晚于退房事件，不能把已不在成员名单的人重新加入可送礼列表。
  const memberIds = new Set(members.map(({ userId }) => userId));
  const roomPeople = channelGiftRecipients(members, micRecipients.filter(({ userId }) => memberIds.has(userId)), sender.userId);
  const micIdSet = new Set(micRecipients.map(({ userId }) => userId));
  const onMic = roomPeople.filter(({ userId }) => micIdSet.has(userId));
  const micIds = onMic.map(({ userId }) => userId);
  // 麦下成员只能由本次资料卡入口预填，工具栏重开时只展示麦上成员。
  const offMicPreset = presetId && !initialRecipientOnMic && !micIdSet.has(presetId)
    ? roomPeople.find(({ userId }) => userId === presetId)
    : undefined;
  const people = offMicPreset ? [...onMic, offMicPreset] : onMic;
  const validIds = new Set(people.map(({ userId }) => userId));
  const roomIds = new Set(roomPeople.map(({ userId }) => userId));
  const recipients = people.filter(({ userId }) => selectedIds.includes(userId));
  const fullMic = micIds.length > 0 && micIds.every((id) => selectedIds.includes(id));
  const removed = selectedIds.filter((id) => !validIds.has(id));
  const removedKey = removed.join(",");
  const recipientLeftRoom = removed.some((id) => !roomIds.has(id));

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
    const sameEntry = previousPresetId.current === presetId;
    previousPresetId.current = presetId;
    if (!removedKey) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      const ids = new Set(removedKey.split(","));
      setSelectedIds((current) => current.filter((id) => !ids.has(id)));
      if (visible && recipientLeftRoom) {
        setMemberLeft(true);
      } else if (visible && sameEntry) {
        showToast("收礼人已下麦，请重新确认赠送对象");
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [presetId, recipientLeftRoom, removedKey, visible]);

  function toggleRecipient(id: string) {
    if (!selectedIds.includes(id) && selectedIds.length >= MAX_CHANNEL_GIFT_RECIPIENTS) {
      showToast("单次最多赠送100人");
      return;
    }
    setSelectedIds((current) => current.includes(id)
      ? current.filter((userId) => userId !== id)
      : [...current, id]);
  }

  function handleRecipientsLeft(ids: string[]) {
    setSelectedIds((current) => current.filter((id) => !ids.includes(id)));
    if (visible && active) {
      setMemberLeft(true);
    }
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
        room={{ roomId, roomVersion, source: initialRecipient ? "ROOM_MEMBER_CARD" : "ROOM_BAR", channel: true, senderAvatar: sender.avatar, recipients, recipientBar, bottomInset: 0, giftOriginRef, onSendStart, onSent, onPrepare, onPendingOrders, onRecipientsLeft: handleRecipientsLeft }}
      />
      <GiftRecipientLeftPrompt visible={active && memberLeft} onDismiss={() => setMemberLeft(false)} />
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
