import type { AvatarFrame } from "@/types/avatar";
import { Dismiss24Regular } from "@fluentui/react-native-icons";
import { useAuthStore } from "@esports/auth";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { channelRoomApi, type ChannelMicState } from "../api/channel.api";
import { ChannelQueueRow } from "./ChannelQueueRow";
import { ChannelSheet } from "./ChannelSheet";

type LobbyMember = { userId: string; nickname?: string; headImage?: string; avatarFrame?: AvatarFrame | null; roleName?: string; roleCode?: string; roleWeight: number };

type ChannelQueueSheetProps = {
  visible: boolean;
  /** 当前麦位快照：queue 即排队数据源（与 PC 端 ChannelQueuePopover 同源） */
  mic: ChannelMicState | null;
  members: LobbyMember[];
  /** 当前用户 id：本人所在行高亮 */
  selfUserId?: string | number | null;
  /** 弹窗打开时补拉最新快照，避免 RTM 事件丢失时展示陈旧队列；返回本次补拉是否成功 */
  refreshMic: () => Promise<boolean>;
  onClose: () => void;
};

/** 麦序排队列表底部弹层（设计稿 3036-129499）：普通用户查看排队名单，本人所在行高亮，无审批操作 */
export function ChannelQueueSheet({ visible, mic, members, selfUserId, refreshMic, onClose }: ChannelQueueSheetProps) {
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.accessToken);
  const queue = mic?.queue ?? [];
  // 打开时的补拉失败标记：队列为空且拉取失败时展示重试入口
  const [loadFailed, setLoadFailed] = useState(false);

  // 打开即补拉最新快照；只在异步回调里写 state（effect 内同步 setState 会触发级联渲染），序号防过期回写
  const loadSeqRef = useRef(0);
  useEffect(() => {
    if (visible) {
      const seq = ++loadSeqRef.current;
      refreshMic().then((ok) => {
        if (seq === loadSeqRef.current) {
          setLoadFailed(!ok);
        }
      });
    }
  }, [visible, refreshMic]);

  // 成员资料快照（sex/birth 供性别年龄展示，对齐在房人员弹层数据源）
  const snapshotQuery = useQuery({
    queryKey: ["channel", "room-members", mic?.roomId],
    queryFn: ({ signal }) => channelRoomApi.members(String(mic?.roomId), token as string),
    enabled: visible && Boolean(mic?.roomId) && Boolean(token),
    staleTime: 30_000,
  });
  const sexes = new Map((snapshotQuery.data ?? []).map((item) => [String(item.userId), item.sex]));
  const births = new Map((snapshotQuery.data ?? []).map((item) => [String(item.userId), item.birth]));

  function retryLoad() {
    const seq = ++loadSeqRef.current;
    setLoadFailed(false);
    refreshMic().then((ok) => {
      if (seq === loadSeqRef.current) {
        setLoadFailed(!ok);
      }
    });
  }

  return (
    <ChannelSheet visible={visible} onClose={onClose} contentStyle={styles.sheet} backdropStyle={styles.backdrop}>
      <View style={[styles.container, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>麦序</Text>
          <Text style={styles.subtitle}>{queue.length} 人排队</Text>
          <Pressable accessibilityLabel="关闭排队列表" onPress={onClose} style={styles.close} hitSlop={8}>
            <Dismiss24Regular color="#0D0D0F" />
          </Pressable>
        </View>
        {queue.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{loadFailed ? "排队名单加载失败" : "暂无排队成员"}</Text>
            {loadFailed ? (
              <Pressable accessibilityLabel="重试加载排队名单" onPress={retryLoad} hitSlop={8}>
                <Text style={styles.retryText}>点击重试</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <FlatList
            data={queue}
            keyExtractor={(item) => item.entryId}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            renderItem={({ item, index }) => {
              const member = members.find((row) => String(row.userId) === String(item.userId));
              return (
                <ChannelQueueRow
                  rank={index + 1}
                  userId={String(item.userId)}
                  nickname={member?.nickname || `用户${item.userId}`}
                  avatar={member?.headImage}
                  avatarFrame={member?.avatarFrame}
                  sex={sexes.get(String(item.userId))}
                  birth={births.get(String(item.userId))}
                  roleName={member?.roleName}
                  roleCode={member?.roleCode}
                  highlighted={String(item.userId) === String(selfUserId)}
                />
              );
            }}
          />
        )}
      </View>
    </ChannelSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  backdrop: { backgroundColor: "rgba(0,0,0,0.7)" },
  // 撑满固定高度的弹层：排队不足时从顶部排布，超出时由下方列表收缩滚动
  container: { flex: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, height: 56, paddingHorizontal: 16 },
  title: { color: "#0A0A0A", fontSize: 16, lineHeight: 24, fontWeight: "500" },
  subtitle: { color: "#999999", fontSize: 14, lineHeight: 22 },
  close: { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginLeft: "auto", marginRight: -8 },
  list: { flexGrow: 0, flexShrink: 1 },
  listContent: { paddingBottom: 8 },
  empty: { paddingVertical: 64, alignItems: "center", gap: 8 },
  emptyText: { color: "#979799", fontSize: 14, lineHeight: 22 },
  retryText: { color: "#FE1F4C", fontSize: 14, lineHeight: 22 },
});
