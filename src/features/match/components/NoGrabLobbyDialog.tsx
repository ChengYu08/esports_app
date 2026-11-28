import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  channelRoomApi,
  fetchClubChannelDirectory,
  getChannelRoomCandidates,
  type ChannelRoom,
} from "@/features/channel/api/channel.api";

type NoGrabLobbyDialogProps = {
  visible: boolean;
  /** 派单所属俱乐部ID；为空时无法加载目录，直接展示错误态 */
  clubId?: string | null;
  onClose: () => void;
  /** 确认进入所选房间；channelId 为频道目录 ID，跳转大厅页进房流程必需 */
  onConfirm: (room: ChannelRoom, channelId?: string) => void;
};

type LobbyRoomItem = {
  room: ChannelRoom;
  count: number;
};

/**
 * 秒杀活动派单无人接单提示：展示派单所属俱乐部频道大厅中有人的房间（在线人数 > 0），
 * 老板选择其中一个后确认，由匹配页跳转频道大厅进入该房间咨询接待客服。
 * 目录与人数均为公开接口（对齐 PC 端 ActivityNoGrabLobbyDialog）。
 */
export function NoGrabLobbyDialog({
  visible,
  clubId,
  onClose,
  onConfirm,
}: NoGrabLobbyDialogProps) {
  const [items, setItems] = useState<LobbyRoomItem[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [channelName, setChannelName] = useState("");
  const [channelId, setChannelId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    async function load() {
      if (!clubId) {
        setError("频道信息缺失，请稍后重试");
        return;
      }
      setLoading(true);
      setError("");
      setItems([]);
      setSelectedRoomId("");
      setChannelName("");
      setChannelId("");
      try {
        const [directory, stats] = await Promise.all([
          fetchClubChannelDirectory(clubId),
          channelRoomApi.stats(clubId),
        ]);
        if (cancelled) return;
        if (!directory) {
          setError("该俱乐部暂未开放频道大厅");
          return;
        }
        setChannelName(directory.channelName);
        setChannelId(directory.id);
        const counts = new Map(
          (stats?.rooms ?? []).map((room) => [String(room.roomId), room.onlineCount ?? 0]),
        );
        // 目录房间按分组顺序排列；只保留人数已知且大于 0 的房间。
        const next = getChannelRoomCandidates(directory)
          .map((room) => ({ room, count: counts.get(String(room.id)) ?? 0 }))
          .filter((item) => item.count > 0);
        setItems(next);
        if (next[0]) {
          setSelectedRoomId(String(next[0].room.id));
        } else {
          setError("频道大厅暂时没有人在线，请稍后再试");
        }
      } catch {
        if (!cancelled) setError("频道大厅加载失败，请稍后重试");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [clubId, visible]);

  const selectedRoom =
    items.find((item) => String(item.room.id) === selectedRoomId)?.room ?? null;

  const hint = channelName
    ? `可前往「${channelName}」频道大厅咨询接待客服，选择有人的房间进入`
    : "可前往频道大厅咨询接待客服，选择有人的房间进入";

  const confirm = () => {
    if (!selectedRoom || loading) return;
    onConfirm(selectedRoom, channelId || undefined);
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.dialog}>
          <Text style={styles.title}>暂时没有大神接单</Text>
          <Text style={styles.hint}>{hint}</Text>
          {loading ? (
            <View style={styles.stateBox}>
              <ActivityIndicator color="#FE1F4C" />
              <Text style={styles.stateText}>正在加载频道大厅…</Text>
            </View>
          ) : error ? (
            <View style={styles.stateBox}>
              <Text style={styles.stateText}>{error}</Text>
            </View>
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
              {items.map((item) => {
                const selected = selectedRoomId === String(item.room.id);
                return (
                  <Pressable
                    key={String(item.room.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    style={[styles.item, selected && styles.itemOn]}
                    onPress={() => setSelectedRoomId(String(item.room.id))}
                  >
                    <Text numberOfLines={1} style={styles.itemName}>
                      {item.room.roomName || "频道房间"}
                    </Text>
                    {item.room.accessType === "PASSWORD" ? (
                      <Text style={styles.lockTag}>密码</Text>
                    ) : null}
                    <Text style={styles.itemCount}>{item.count}人</Text>
                    <View style={[styles.radio, selected && styles.radioOn]} />
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
          <View style={styles.actions}>
            <Pressable style={[styles.action, styles.actionCancel]} onPress={onClose}>
              <Text style={styles.actionCancelText}>取消</Text>
            </Pressable>
            <Pressable
              disabled={!selectedRoom || loading}
              style={[
                styles.action,
                styles.actionConfirm,
                (!selectedRoom || loading) && styles.actionDisabled,
              ]}
              onPress={confirm}
            >
              <Text style={styles.actionConfirmText}>进入大厅</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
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
