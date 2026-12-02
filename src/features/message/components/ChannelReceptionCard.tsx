import { memo, useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuthStore } from "@esports/auth";

import { channelRoomApi } from "@/features/channel/api/channel.api";
import { checkChannelEntryCapacity } from "@/features/channel/channel-entry-capacity";
import { clearChannelReceptionEntry, markChannelReceptionEntry } from "@/features/channel/channel-reception-entry";
import { CHANNEL_RECEPTION_CALL_TTL_MS } from "@/features/channel/channel-reception-notice";
import { showToast } from "@/shared/ui/app-toast";

import type { ChannelReceptionCallMessage } from "../chat-message";

/** 派单助手中的频道呼叫接待卡片（对齐 PC 端 ChannelReceptionCard.vue） */
export const ChannelReceptionCard = memo(function ChannelReceptionCard({
  item,
}: {
  item: ChannelReceptionCallMessage;
}) {
  const { notice } = item;
  const [ended, setEnded] = useState(() => {
    const remaining = Math.min(
      notice.calledAt + CHANNEL_RECEPTION_CALL_TTL_MS - Date.now(),
      CHANNEL_RECEPTION_CALL_TTL_MS,
    );
    return remaining <= 0;
  });
  const [entering, setEntering] = useState(false);

  // 历史卡片到期后继续展示，实际进房资格以服务端校验结果为准。
  useEffect(() => {
    const remaining = Math.min(
      notice.calledAt + CHANNEL_RECEPTION_CALL_TTL_MS - Date.now(),
      CHANNEL_RECEPTION_CALL_TTL_MS,
    );
    if (remaining <= 0) {
      setEnded(true);
      return;
    }
    setEnded(false);
    const timer = setTimeout(() => {
      setEnded(true);
    }, remaining);
    return () => {
      clearTimeout(timer);
    };
  }, [notice.callId, notice.calledAt]);

  const handleEnterRoom = useCallback(async () => {
    if (ended || entering) {
      return;
    }
    const token = useAuthStore.getState().accessToken;
    const userId = String(useAuthStore.getState().user?.id || "");
    if (!token || !userId) {
      showToast("请登录后进入频道");
      return;
    }

    setEntering(true);
    try {
      const active = await channelRoomApi.isReceptionNoticeActive(
        notice.roomId,
        notice.roomVersion,
        notice.callId,
        token,
      );
      if (!active) {
        setEnded(true);
        showToast("该呼叫已结束");
        return;
      }

      await checkChannelEntryCapacity(notice.clubId, notice.channelId, token, notice.roomId);
      if (useAuthStore.getState().accessToken !== token) {
        return;
      }

      markChannelReceptionEntry(notice.roomId, notice.clubId, userId, Date.now() + 120_000);
      router.push({
        pathname: "/club/channel-lobby",
        params: {
          clubId: notice.clubId,
          channelId: notice.channelId,
          roomId: notice.roomId,
        },
      });
    } catch (cause) {
      clearChannelReceptionEntry(notice.roomId, notice.clubId, userId);
      showToast(cause instanceof Error ? cause.message : "打开频道房间失败，请重试");
    } finally {
      setEntering(false);
    }
  }, [ended, entering, notice.callId, notice.channelId, notice.clubId, notice.roomId, notice.roomVersion]);

  return (
    <View style={[styles.card, ended && styles.cardDone]}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>有用户呼叫接待</Text>
      </View>
      <Text numberOfLines={1} style={styles.subtitle}>
        {notice.playerName} {ended ? "请求接待" : "正在呼叫"}
      </Text>
      <View style={styles.actionRow}>
        {ended ? (
          <Text style={styles.status}>已结束</Text>
        ) : (
          <Pressable
            accessibilityLabel="进入房间"
            accessibilityRole="button"
            disabled={entering}
            onPress={handleEnterRoom}
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
          >
            <Text style={styles.buttonText}>{entering ? "进入中…" : "进入房间"}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    width: "100%",
    minWidth: 0,
    maxWidth: "100%",
    padding: 12,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    gap: 8,
  },
  cardDone: { opacity: 0.65 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    flex: 1,
    color: "#0A0A0A",
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 22,
  },
  subtitle: {
    color: "#0A0A0A",
    fontSize: 12,
    fontWeight: "400",
    lineHeight: 18,
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  button: {
    height: 26,
    minWidth: 72,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#FE1F4C",
    backgroundColor: "#FFFFFF",
  },
  buttonPressed: { opacity: 0.78 },
  buttonText: {
    color: "#FE1F4C",
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 18,
  },
  status: {
    color: "#999999",
    fontSize: 12,
    lineHeight: 18,
  },
});
