import { useNavigationContainerRef, usePathname } from "expo-router";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";

import { useChannelWindow, type ChannelWindowParams } from "../channel-window";
import ChannelLobbyScreen from "../screens/ChannelLobbyScreen";

// 打开时先快速响应，再在终点平稳减速；关闭时由慢到快离场。
const OPEN_EASING = Easing.bezier(0.16, 1, 0.3, 1);
const CLOSE_EASING = Easing.bezier(0.4, 0, 1, 1);
// 二级页让位延迟：新页面压在窗口下面做原生转场（push 约 300-400ms），必须等它盖满屏幕后
// 再隐藏窗口，否则转场期间会露出窗口底下的原页面
const SECONDARY_COVER_DELAY_MS = 400;

export function ChannelWindowHost() {
  const { mode, params, origin, point, openSeq } = useChannelWindow();
  const pathname = usePathname();
  const navigation = useNavigationContainerRef();
  // 同路径 push 只会改变页面实例，pathname 不变；订阅导航状态才能及时让出大厅浮层。
  const subscribeToNavigation = useCallback((listener: () => void) => navigation.addListener("state", listener), [navigation]);
  const getRouteKey = useCallback(() => {
    if (!navigation.isReady()) {
      return null;
    }
    const route = navigation.getCurrentRoute() as { key: string } | undefined;
    return route?.key ?? null;
  }, [navigation]);
  const routeKey = useSyncExternalStore(subscribeToNavigation, getRouteKey, getRouteKey);
  const { width, height } = useWindowDimensions();
  const [mounted, setMounted] = useState<ChannelWindowParams | null>(null);
  const [progress] = useState(() => new Animated.Value(0));
  // 大厅窗口压在路由栈之上（zIndex 90），打开期间全屏接管点击，路由栈只会被房间自身的跳转
  // 改变（相册 /media-picker、成员主页/私信、派单进度 /match/matching、订单页、房管理/代客
  // 派单二级页、App 内 WebView 等）。栈顶一旦偏离打开时所在的页面，必须隐藏窗口让位给新页面，
  // 否则新页面会被盖在窗口下面（如点发送图片后相册打开在房间下一层）；返回原页面时窗口自动恢复。
  // 注意不能用路由白名单判断：房间还能从私信页等页面打开/恢复，白名单会把这些底页误判成二级页
  const [baseRoute, setBaseRoute] = useState<{ pathname: string; key: string | null } | null>(null);
  const prevModeRef = useRef(mode);
  // 已重录锚点的 openSeq:open 是显式打开动作,每次都应以当前路由重录锚点;
  // 否则窗口已 open 时经由二级页(如聊天页)再次点开邀请卡,锚点停留在旧页面,
  // routeDiverged 恒为 true,窗口永久隐藏,切房在后台静默发生,用户看聊天页像卡死
  const anchoredOpenSeqRef = useRef<number | null>(null);
  useEffect(() => {
    if (mode === "open" && anchoredOpenSeqRef.current !== openSeq) {
      anchoredOpenSeqRef.current = openSeq;
      setBaseRoute({ pathname, key: routeKey });
    }
    // 关闭/最小化时清掉锚点：下次在其他页面打开时第一帧不会被旧锚点误判成二级页
    if (mode !== "open" && baseRoute != null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 锚点随窗口生命周期登记/清理，非渲染派生状态
      setBaseRoute(null);
    }
    prevModeRef.current = mode;
  }, [mode, openSeq, pathname, routeKey, baseRoute]);
  // 栈顶偏离锚点 = 房间内发起了跳转：立即停掉窗口交互（转场期间不可再点房间），
  // 但窗口本身延迟 SECONDARY_COVER_DELAY_MS 再隐藏，让新页面先在窗口下面完成转场
  const routeDiverged = mode === "open" && baseRoute != null && (
    pathname !== baseRoute.pathname || (baseRoute.key != null && routeKey != null && routeKey !== baseRoute.key)
  );
  const [secondary, setSecondary] = useState(false);
  useEffect(() => {
    if (!routeDiverged) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 路由归位即恢复窗口显示，联动状态刻意同步
      setSecondary(false);
      return;
    }
    const timer = setTimeout(() => {
      setSecondary(true);
    }, SECONDARY_COVER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [routeDiverged]);
  // 窗口被二级页盖住期间发布 covered:房间仍连着只是不在屏幕上,悬浮胶囊据此显示,
  // 用户可随时点回房间。跟随 secondary 的延迟,等二级页转场盖满后胶囊再出现,避免转场期间叠显。
  // 窗口最小化/关闭时不属于「被盖住」(胶囊由 mode 驱动),所以限定 mode === "open"
  useEffect(() => {
    useChannelWindow.getState().setCovered(mode === "open" && secondary);
  }, [mode, secondary]);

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
    <View pointerEvents={routeDiverged || secondary || mode !== "open" ? "none" : "auto"} style={[StyleSheet.absoluteFill, { zIndex: 90, display: secondary ? "none" : "flex" }]}>
      <Animated.View style={{ flex: 1, opacity: progress, transform }}>
        <ChannelLobbyScreen key={`${mounted.clubId}:${mounted.channelId}:${mounted.roomId ?? ""}`} windowParams={mounted} routeDiverged={routeDiverged} />
      </Animated.View>
    </View>
  );
}
