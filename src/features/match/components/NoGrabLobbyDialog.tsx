import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ChannelRoom } from "@/features/channel/api/channel.api";
import type { NoGrabLobbyRooms } from "@/features/match/no-grab-lobby-rooms";

type Props = {
  visible: boolean;
  options: NoGrabLobbyRooms | null;
  onClose: () => void;
  onConfirm: (room: ChannelRoom, channelId: string) => Promise<void>;
};

/** 房间在显示前筛选完成，弹窗只负责选择，空列表不展示。 */
export function NoGrabLobbyDialog({ visible, options, onClose, onConfirm }: Props) {
  const [selectedId, setSelectedId] = useState("");
  const confirming = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    if (visible) {
      confirming.current = false;
      setSubmitting(false);
      setError("");
    }
    return () => { generation.current++; };
  }, [visible, options]);
  if (!options?.rooms.length) {
    return null;
  }
  const items = options.rooms;
  const selected = items.find(item => String(item.room.id) === selectedId) ?? items[0];
  const confirm = async () => {
    if (confirming.current) {
      return;
    }
    confirming.current = true;
    const current = generation.current;
    setSubmitting(true);
    setError("");
    try {
      await onConfirm(selected.room, options.channelId);
    } catch (cause) {
      if (current === generation.current) {
        setError(cause instanceof Error ? cause.message : "派单卡片发送失败，请重试");
      }
    } finally {
      if (current === generation.current) {
        confirming.current = false;
        setSubmitting(false);
      }
    }
  };
  const close = () => {
    if (!confirming.current) {
      onClose();
    }
  };
  return <Modal transparent visible={visible} animationType="fade" onRequestClose={close}>
    <View style={styles.backdrop}><View style={styles.dialog}>
      <Text style={styles.title}>暂时没有大神接单</Text>
      <Text style={styles.hint}>可前往「{options.channelName}」频道大厅咨询接待客服，选择有人的房间进入</Text>
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        {items.map(item => {
          const checked = item === selected;
          return <Pressable key={String(item.room.id)} disabled={submitting} accessibilityRole="radio" accessibilityState={{ checked, disabled: submitting }}
            style={[styles.item, checked && styles.itemOn]} onPress={() => setSelectedId(String(item.room.id))}>
            <Text numberOfLines={1} style={styles.itemName}>{item.room.roomName || "频道房间"}</Text>
            <Text style={styles.itemCount}>{item.count}人</Text><View style={[styles.radio, checked && styles.radioOn]} />
          </Pressable>;
        })}
      </ScrollView>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Pressable disabled={submitting} style={[styles.action, styles.actionCancel]} onPress={close}><Text style={styles.actionCancelText}>取消</Text></Pressable>
        <Pressable disabled={submitting} style={[styles.action, styles.actionConfirm]} onPress={confirm}><Text style={styles.actionConfirmText}>{submitting ? "正在进入…" : "进入大厅"}</Text></Pressable>
      </View>
    </View></View>
  </Modal>;
}

const styles = StyleSheet.create({
  error: { color: "#FE4267", fontSize: 12, lineHeight: 18 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  dialog: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 20,
    gap: 12,
  },
  title: {
    color: "#111111",
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
  },
  hint: {
    color: "#888888",
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  stateBox: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  stateText: {
    color: "#888888",
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },
  list: {
    maxHeight: 300,
  },
  listContent: {
    gap: 8,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#E5E8EC",
    borderRadius: 8,
  },
  itemOn: {
    borderColor: "#FE1F4C",
    backgroundColor: "rgba(254, 31, 76, 0.08)",
  },
  itemName: {
    flex: 1,
    color: "#111111",
    fontSize: 14,
    lineHeight: 22,
  },
  lockTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: "#F5F6F7",
    color: "#72727A",
    fontSize: 11,
    lineHeight: 16,
    overflow: "hidden",
  },
  itemCount: {
    color: "#969AA0",
    fontSize: 12,
    lineHeight: 18,
  },
  radio: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#C6C7CD",
  },
  radioOn: {
    borderColor: "#FE1F4C",
    borderWidth: 5,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
  },
  action: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    height: 42,
    backgroundColor: "#F5F6F7",
  },
  actionCancel: {},
  actionCancelText: {
    color: "#111111",
    fontSize: 14,
  },
  actionConfirm: {
    backgroundColor: "#FE4267",
  },
  actionDisabled: {
    opacity: 0.5,
  },
  actionConfirmText: {
    color: "#FFFFFF",
    fontSize: 14,
  },
});
