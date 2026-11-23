import { usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";

import { useChannelWindow, type ChannelWindowParams } from "../channel-window";
import ChannelLobbyScreen from "../screens/ChannelLobbyScreen";

// 打开时先快速响应，再在终点平稳减速；关闭时由慢到快离场。
const OPEN_EASING = Easing.bezier(0.16, 1, 0.3, 1);
const CLOSE_EASING = Easing.bezier(0.4, 0, 1, 1);

export function ChannelWindowHost() {
  const { mode, params, origin, point } = useChannelWindow();
  const pathname = usePathname();
  const { width, height } = useWindowDimensions();
  const [mounted, setMounted] = useState<ChannelWindowParams | null>(null);
  const [progress] = useState(() => new Animated.Value(0));
  const secondary = pathname.startsWith("/club/channel-room-management") || pathname.startsWith("/club/channel-dispatch");

  useEffect(() => {
    if (mode === "open" && params) {
      if (!mounted || mounted !== params) {
        // 保留页面至退场完成，并在新窗口参数到达时切换实例。
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setMounted(params);
      }
      const frame = requestAnimationFrame(() => {
        Animated.timing(progress, { toValue: 1, duration: 300, easing: OPEN_EASING, useNativeDriver: true }).start();
      });
      return () => cancelAnimationFrame(frame);
    }
    if (mounted) {
      Animated.timing(progress, { toValue: 0, duration: 230, easing: CLOSE_EASING, useNativeDriver: true }).start(({ finished }) => {
        if (finished && useChannelWindow.getState().mode === "closed") {
          setMounted(null);
        }
      });
    }
  }, [mode, params, progress, mounted]);

  if (!mounted) {
    return null;
  }
  const icon = mode === "minimized" || (mode === "open" && origin === "icon");
  const x = point?.x ?? width - 70;
  const y = point?.y ?? height - 184;
  const transform = icon ? [
    { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [x - width / 2, 0] }) },
    { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [y - height / 2, 0] }) },
    { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.12, 1] }) },
  ] : [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }];

  return (
    <View pointerEvents={secondary || mode !== "open" ? "none" : "auto"} style={[StyleSheet.absoluteFill, { zIndex: 90, display: secondary ? "none" : "flex" }]}>
      <Animated.View style={{ flex: 1, opacity: progress, transform }}>
        <ChannelLobbyScreen key={`${mounted.clubId}:${mounted.channelId}:${mounted.roomId ?? ""}`} windowParams={mounted} />
      </Animated.View>
    </View>
  );
}
