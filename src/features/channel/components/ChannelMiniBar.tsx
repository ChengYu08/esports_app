import { Dismiss16Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, usePathname } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useAuthStore } from "@esports/auth";

import { fetchClubDetail } from "@/features/home/api/home.api";
import { voiceRoomApi } from "@/features/voice-room/voice-room.api";
import { leaveVoiceChatRoom } from "@/features/voice-room/voice-room-rongcloud";
import { leaveVoiceRtc, muteVoiceRtc } from "@/features/voice-room/voice-room-rtc";
import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";

const fallbackClubIcon = require("../../../../assets/images/channel/club-icon.png");

/** 频道房最小化胶囊的隐藏页面：频道大厅本身、语聊房与全屏覆盖页（对齐语聊房悬浮球隐藏逻辑） */
const MINI_BAR_HIDDEN_PATH_PREFIXES = [
  "/club/channel-lobby",
  "/voice-room/",
  "/image-preview",
] as const;

/** 与语聊房悬浮球同款默认悬浮位：距屏幕底 204（Figma 2364:96434 体系），贴右缘留 12 间距 */
const MINI_BAR_BOTTOM = 204;

/**
 * 频道房最小化悬浮胶囊（对齐设计稿 3308-139616）：白底圆角 50 描边灰，
 * 左侧俱乐部 logo + 房间名/俱乐部名，右侧关闭=退出房间。
 * 点胶囊回频道大厅（音频会话由全局 session 保持，与语聊房最小化同一交互）。
 */
export function ChannelMiniBar() {
  const pathname = usePathname();
  const token = useAuthStore((state) => state.accessToken);
  const room = useVoiceRoomSessionStore((state) => state.activeRoom);
  // 退出请求进行中：防重复点击（服务端退房失败要留在房间并提示）
  const [leaving, setLeaving] = useState(false);
  const isChannelRoom = room?.roomType === "CHANNEL";
  const hidden = MINI_BAR_HIDDEN_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  // logo/俱乐部名复用大厅进房时的俱乐部详情缓存（queryKey 一致，直接命中）
  const clubQuery = useQuery({
    queryKey: ["club", "detail", room?.clubId],
    queryFn: ({ signal }) => fetchClubDetail(String(room?.clubId), signal),
    enabled: isChannelRoom && Boolean(room?.clubId),
    staleTime: 60_000,
  });

  if (!isChannelRoom || !room || hidden) {
    return null;
  }

  // 最小化回大厅：带俱乐部/频道上下文重新进栈，进房流程由 useChannelLobby 依据在房会话恢复
  function openRoom() {
    router.push({
      pathname: "/club/channel-lobby",
      params: { clubId: String(room?.clubId), channelId: String(room?.channelId), channelName: room?.roomName },
    });
  }

  // 退出频道房：与 use-channel-lobby.leave 同序——静音并退服务端房间，成功后才清本地 RTC/IM 连接与会话
  async function leaveRoom() {
    if (!room || !token || leaving) {
      return;
    }
    setLeaving(true);
    const isCurrent = () => {
      const active = useVoiceRoomSessionStore.getState().activeRoom;
      return useAuthStore.getState().accessToken === token && active?.roomId === room.roomId && active.roomVersion === room.roomVersion;
    };
    try {
      if (isCurrent()) {
        muteVoiceRtc(true);
      }
      await voiceRoomApi.leave(room.roomId, room.roomVersion, token);
    } catch (cause) {
      setLeaving(false);
      Alert.alert("退出失败", cause instanceof Error ? cause.message : "请稍后重试");
      return;
    }
    if (isCurrent()) {
      await Promise.allSettled([leaveVoiceRtc(), room.rongChatroomId ? leaveVoiceChatRoom(room.rongChatroomId) : Promise.resolve()]);
      if (isCurrent()) {
        useVoiceRoomSessionStore.getState().clearActiveRoom(room.roomId);
      }
    }
    setLeaving(false);
  }

  return (
    <View pointerEvents="box-none" style={styles.overlay}>
      <Pressable
        accessible
        accessibilityRole="button"
        accessibilityLabel={`返回${room.roomName || "频道大厅"}`}
        accessibilityHint="语音连接保持中，点击展开频道大厅"
        onPress={openRoom}
        style={styles.bar}
      >
        <Image
          source={clubQuery.data?.logoUrl ? { uri: clubQuery.data.logoUrl } : fallbackClubIcon}
          style={styles.logo}
          contentFit="cover"
        />
        <View style={styles.copy}>
          <Text numberOfLines={1} style={styles.roomName}>{room.roomName || "频道大厅"}</Text>
          {clubQuery.data?.name ? <Text numberOfLines={1} style={styles.clubName}>{clubQuery.data.name}</Text> : null}
        </View>
        <Pressable
          accessibilityLabel="退出频道房"
          accessibilityState={{ busy: leaving }}
          onPress={leaving ? undefined : leaveRoom}
          style={styles.close}
          hitSlop={8}
        >
          <Dismiss16Regular color="#7F7F80" />
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 100 },
  bar: {
    position: "absolute",
    right: 12,
    bottom: MINI_BAR_BOTTOM,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    // 设计稿 3308-139616：padding 4px 8px 4px 4px，logo 32 → 胶囊高 40
    paddingVertical: 4,
    paddingRight: 8,
    paddingLeft: 4,
    borderRadius: 50,
    backgroundColor: "#FFFFFF",
    borderWidth: 0.5,
    borderColor: "#CECECE",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  logo: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#F5F6F7" },
  copy: { maxWidth: 150, gap: 2, justifyContent: "center" },
  roomName: { color: "#0D0D0F", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  clubName: { color: "#656566", fontSize: 10, lineHeight: 14 },
  close: { width: 16, height: 16, alignItems: "center", justifyContent: "center" },
});
