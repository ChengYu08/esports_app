import { useChannelWindow } from "../channel-window";
import { Dismiss16Regular } from "@fluentui/react-native-icons";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { usePathname } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { clamp, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "@esports/auth";

import { fetchClubDetail } from "@/features/home/api/home.api";
import { voiceRoomApi } from "@/features/voice-room/voice-room.api";
import { leaveVoiceChatRoom } from "@/features/voice-room/voice-room-rongcloud";
import { leaveVoiceRtc, muteVoiceRtc } from "@/features/voice-room/voice-room-rtc";
import { useVoiceRoomSessionStore } from "@/features/voice-room/voice-room-session";
import { beginChannelMediaExit, resumeChannelMedia } from "../channel-media-exit";
import { layout } from "@/shared/theme/tokens";

function saveMiniBarPoint(x: number, y: number) {
  useChannelWindow.getState().setPoint({ x, y });
}

const fallbackClubIcon = require("../../../../assets/images/channel/club-icon.png");

/** 频道房最小化胶囊的隐藏页面：频道大厅及其二级页（房间管理/代客派单）、语聊房与全屏覆盖页（对齐悬浮球隐藏逻辑） */
const MINI_BAR_HIDDEN_PATH_PREFIXES = [
  "/club/channel-lobby",
  "/club/channel-room-management",
  "/club/channel-dispatch",
  "/voice-room/",
  "/image-preview",
] as const;

/** logo 32 + 上下 padding 4 → 胶囊高 40 */
const BAR_HEIGHT = 40;
/** 拖动吸附时距屏幕左右边缘的间距 */
const EDGE_MARGIN = 12;

/**
 * 频道房最小化悬浮胶囊（对齐设计稿 3308-139616）：白底圆角 50 描边灰，
 * 左侧俱乐部 logo + 房间名/俱乐部名，右侧关闭=退出房间。
 * 点胶囊回频道大厅（音频会话由全局 session 保持，与语聊房最小化同一交互）；
 * 可整体拖动，松手按当前位置就近吸附屏幕左右边缘。
 */
export function ChannelMiniBar() {
  const pathname = usePathname();
  const windowMode = useChannelWindow((state) => state.mode);
  const token = useAuthStore((state) => state.accessToken);
  const room = useVoiceRoomSessionStore((state) => state.activeRoom);
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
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

  // 拖动位移（对齐悬浮球：基准位 + 位移 clamp，胶囊隐藏期间组件保持挂载，位置不丢）。
  // 横向基准贴右缘（right: 12），translateX 0 = 右缘，负值向左移；纵向基准距底 204
  const visibility = useSharedValue(windowMode === "open" ? 0 : 1);
  useEffect(() => {
    // 房间窗口与胶囊互斥：窗口打开时胶囊同帧立即隐藏，不做淡出，
    // 避免与房间 300ms 入场动画叠显（如从联盟首页进房时胶囊跟着房间一起冒出来）；
    // 最小化时保留 200ms 淡入，与窗口缩小收进胶囊的退场动画衔接
    if (windowMode === "open") {
      visibility.set(0);
    } else {
      visibility.set(withTiming(1, { duration: 200 }));
    }
  }, [windowMode, visibility]);
  const visibilityStyle = useAnimatedStyle(() => ({ opacity: visibility.get() }));
  const barWidth = useSharedValue(0);
  const offsetX = useSharedValue(0);
  const offsetY = useSharedValue(0);
  const dragStartX = useSharedValue(0);
  const dragStartY = useSharedValue(0);

  // 默认出现位置 = 拖动最低位：胶囊底边贴 APP 底部 tab 栏顶边（tab 栏总高 = 内容高 58 + 底部安全区，与 AppTabBar 同算法），
  // 往上可拖到状态栏下方，往下不超过 tab 栏顶边
  const tabTopY = screenHeight - layout.tabBarHeight - insets.bottom;
  const defaultY = Math.max(insets.top, tabTopY - BAR_HEIGHT);
  const minY = insets.top - defaultY;
  const maxY = Math.max(0, tabTopY - BAR_HEIGHT - defaultY);

  // 只挂 Pan 手势（阈值 6px）：未达阈值时原生点击照常落到 Pressable（打开/退出），拖动时手势接管并取消按压。
  // 注意：手势回调是 UI 线程 worklet，不能调用 JS 侧闭包函数，可拖区间表达式须内联（sharedValue.get 与数值捕获合法）
  const gesture = useMemo(() => {
    return Gesture.Pan()
      .minDistance(6)
      .maxPointers(1)
      .onStart(() => {
        dragStartX.set(offsetX.get());
        dragStartY.set(offsetY.get());
      })
      .onUpdate((event) => {
        const shift = Math.max(0, screenWidth - EDGE_MARGIN * 2 - barWidth.get());
        offsetX.set(clamp(dragStartX.get() + event.translationX, -shift, 0));
        offsetY.set(clamp(dragStartY.get() + event.translationY, minY, maxY));
      })
      .onEnd((event) => {
        const shift = Math.max(0, screenWidth - EDGE_MARGIN * 2 - barWidth.get());
        // 松手按当前位置就近吸附左/右边缘（中点为界），纵向留在拖动位置
        const currentX = clamp(dragStartX.get() + event.translationX, -shift, 0);
        offsetX.set(withSpring(currentX <= -shift / 2 ? -shift : 0));
        const targetX = currentX <= -shift / 2 ? -shift : 0;
        const targetY = clamp(dragStartY.get() + event.translationY, minY, maxY);
        offsetY.set(withSpring(targetY));
        runOnJS(saveMiniBarPoint)(screenWidth - EDGE_MARGIN - barWidth.get() / 2 + targetX, defaultY + targetY + BAR_HEIGHT / 2);
      });
  }, [barWidth, dragStartX, dragStartY, maxY, minY, offsetX, offsetY, screenWidth, defaultY]);

  const positionStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: clamp(offsetX.get(), -Math.max(0, screenWidth - EDGE_MARGIN * 2 - barWidth.get()), 0) },
      { translateY: defaultY + clamp(offsetY.get(), minY, maxY) },
    ],
  }));

  if (!isChannelRoom || !room || hidden) {
    return null;
  }

  // 最小化回大厅：带俱乐部/频道上下文重新进栈，进房流程由 useChannelLobby 依据在房会话恢复
  function openRoom() {
    useChannelWindow.getState().open({ clubId: String(room?.clubId), channelId: String(room?.channelId), roomId: room?.roomId }, "icon");
  }

  // 退出频道房：与 use-channel-lobby.leave 同序——先停止恢复，再静音并退服务端房间，成功后才清本地 RTC/IM 连接与会话
  async function leaveRoom() {
    if (!room || !token || leaving) {
      return;
    }
    // 大厅处于最小化时恢复任务仍在运行：退出意图先行，在途的进房、续期、切角色与重连立即失效
    beginChannelMediaExit();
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
      // 退房失败：用户仍在房内，恢复语音连接调度
      resumeChannelMedia();
      setLeaving(false);
      Alert.alert("退出失败", cause instanceof Error ? cause.message : "请稍后重试");
      return;
    }
    if (isCurrent()) {
      await Promise.allSettled([leaveVoiceRtc(), room.rongChatroomId ? leaveVoiceChatRoom(room.rongChatroomId) : Promise.resolve()]);
      if (isCurrent()) {
        useVoiceRoomSessionStore.getState().clearActiveRoom(room.roomId);
        useChannelWindow.getState().close();
      }
    }
    setLeaving(false);
  }

  // 胶囊本体：双端同一样式，投影参数见 barInner（Android 走 elevation，iOS 走原生阴影）
  const barNode = (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityLabel={`返回${room.roomName || "频道大厅"}`}
      accessibilityHint="语音连接保持中，点击展开频道大厅，可拖动吸附屏幕左右边缘"
      onPress={openRoom}
      style={styles.barInner}
    >
      <Image
        source={clubQuery.data?.logoUrl ? { uri: clubQuery.data.logoUrl } : fallbackClubIcon}
        style={styles.logo}
        contentFit="cover"
      />
      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.roomName}>{Array.from(room.roomName || "频道大厅").slice(0, 4).join("")}{Array.from(room.roomName || "频道大厅").length > 4 ? "…" : ""}</Text>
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
  );

  return (
    <View pointerEvents={windowMode === "open" ? "none" : "box-none"} style={styles.overlay}>
      <GestureDetector gesture={gesture}>
        <Animated.View onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          barWidth.set(width);
          useChannelWindow.getState().setPoint({ x: screenWidth - EDGE_MARGIN - width / 2 + offsetX.get(), y: defaultY + offsetY.get() + BAR_HEIGHT / 2 });
        }} style={[styles.bar, positionStyle, visibilityStyle]}>
          {barNode}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  // 层级低于 ChannelWindowHost 的 90：即使动画时序差导致两者短暂共存，胶囊也在房间底层
  overlay: { ...StyleSheet.absoluteFill, zIndex: 80 },
  bar: {
    position: "absolute",
    top: 0,
    right: EDGE_MARGIN,
  },
  // 设计稿 3308-139616：padding 4px 8px 4px 4px，gap 12，白底圆角 50 描边 0.5 灰；投影参数见 barInner
  barInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
    paddingRight: 8,
    paddingLeft: 4,
    borderRadius: 50,
    backgroundColor: "#FFFFFF",
    borderWidth: 0.5,
    borderColor: "#CECECE",
    minHeight: BAR_HEIGHT,
    // 投影 0 4 50 rgba(0,0,0,0.075)：必须挂在带背景+圆角的视图本体上——
    // 挂在透明包装层时 Android elevation 不渲染、iOS 阴影跟随内容也不稳定。
    // iOS shadowRadius 为设计模糊半径（可见范围 ≈ 2×半径），产品要求有效范围×4 → 50×4=200；
    // Android elevation 无模糊参数，范围随 elevation 增大；×4=8 观感过重，按产品要求定为 5
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.075,
    shadowRadius: 200,
    elevation: 5,
  },
  logo: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#F5F6F7" },
  copy: { maxWidth: 150, gap: 2, justifyContent: "center" },
  roomName: { color: "#0D0D0F", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  clubName: { color: "#656566", fontSize: 10, lineHeight: 14 },
  close: { width: 16, height: 16, alignItems: "center", justifyContent: "center" },
});
