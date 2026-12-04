import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Rect,
  Stop,
} from "react-native-svg";
import Animated, {
  cancelAnimation,
  Easing,
  FadeInUp,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import type { MatchGame } from "@/features/match/api/match.types";

/** Figma 532:105041 雷达尺寸 */
const RADAR_SIZE = 279;
/** Figma Ellipse 33791 / 33790：stroke 16，路径相对外框内缩 8 */
const RING_STROKE = 16;
const RING_PATH_INSET = RING_STROKE / 2;

/** 雷达头像位置 */
const DECOR_SLOTS = [
  {
    left: 64,
    top: 13,
    size: 56,
    bordered: true,
    source: require("../../../../assets/images/radar-avatar-1.png"),
  },
  {
    left: 220,
    top: 77,
    size: 58,
    source: require("../../../../assets/images/radar-avatar-2.png"),
  },
  {
    left: 182,
    top: 26,
    size: 24,
    source: require("../../../../assets/images/radar-avatar-3.png"),
  },
  {
    left: 182,
    top: 198,
    size: 29,
    source: require("../../../../assets/images/radar-avatar-4.png"),
  },
  {
    left: 249,
    top: 170,
    size: 20,
    source: require("../../../../assets/images/radar-avatar-5.png"),
  },
  {
    left: 18,
    top: 204,
    size: 20,
    source: require("../../../../assets/images/radar-avatar-6.png"),
  },
  {
    left: 2,
    top: 102,
    size: 40,
    source: require("../../../../assets/images/radar-avatar-7.png"),
  },
  {
    left: 64,
    top: 213,
    size: 52,
    source: require("../../../../assets/images/radar-avatar-8.png"),
  },
] as const;

/** 扩散圈从中心 logo 外圈扩到雷达外缘的缩放起点（logo 直径 76） */
const RIPPLE_SCALE_START = 76 / RADAR_SIZE;
/** 扫描光束角度谐波分段的水平镜像宽度：在 3200ms 里转完 360° */
const SWEEP_PERIOD_MS = 3200;
/** 头像呼吸浮动幅度（px） */
const AVATAR_FLOAT_Y = 2.5;

/** Figma 三圆环：外/中描边圆 + 内填充圆，不用图片 */
function RadarRings() {
  const center = RADAR_SIZE / 2;
  const outerR = center - RING_PATH_INSET;
  const midR = 211 / 2 - RING_PATH_INSET;
  /** Ellipse 33789：left 68 / top 67 / size 144 */
  const innerCx = 68 + 72;
  const innerCy = 67 + 72;

  return (
    <Svg
      width={RADAR_SIZE}
      height={RADAR_SIZE}
      style={styles.ringsSvg}
      pointerEvents="none"
    >
      <Circle
        cx={center}
        cy={center}
        r={outerR}
        stroke="#FFFFFF"
        strokeWidth={RING_STROKE}
        strokeOpacity={0.01}
        fill="none"
      />
      <Circle
        cx={center}
        cy={center}
        r={midR}
        stroke="#FFFFFF"
        strokeWidth={RING_STROKE}
        strokeOpacity={0.03}
        fill="none"
      />
      <Circle
        cx={innerCx}
        cy={innerCy}
        r={72}
        fill="#FFFFFF"
        fillOpacity={0.05}
      />
    </Svg>
  );
}

/** 中心向外扩散的雷达波，错相位三层 */
function RadarRipple({ delay, active }: { delay: number; active: boolean }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      progress.set(0);
      return;
    }
    progress.set(
      withDelay(
        delay,
        withRepeat(
          withTiming(1, {
            duration: 2400,
            easing: Easing.out(Easing.quad),
          }),
          -1,
          false,
        ),
      ),
    );
    return () => cancelAnimation(progress);
  }, [active, delay, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.15, 1], [0, 0.5, 0]),
    transform: [
      {
        scale: interpolate(progress.get(), [0, 1], [RIPPLE_SCALE_START, 1]),
      },
    ],
  }));

  return (
    <Animated.View
      style={[styles.ripple, animatedStyle]}
      pointerEvents="none"
    />
  );
}

/** 360° 旋转的雷达扫描光束（一个从中心出发的楔形渐变） */
function RadarSweep({ active }: { active: boolean }) {
  const rotation = useSharedValue(0);
  const center = RADAR_SIZE / 2;
  /** 楔形尖端超出画布，靠 radarClip overflow:hidden 裁剪 */
  const wedgeWidth = RADAR_SIZE * 2;

  useEffect(() => {
    if (!active) {
      rotation.set(0);
      return;
    }
    rotation.set(
      withRepeat(
        withTiming(360, { duration: SWEEP_PERIOD_MS, easing: Easing.linear }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(rotation);
  }, [active, rotation]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotateZ: `${rotation.get()}deg` }],
  }));

  return (
    <Animated.View
      style={[styles.sweepWrap, animatedStyle]}
      pointerEvents="none"
    >
      <Svg width={RADAR_SIZE} height={RADAR_SIZE}>
        <Defs>
          <LinearGradient id="sweep" x1="0" y1="0.5" x2="1" y2="0.5">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
            <Stop offset="0.62" stopColor="#FFFFFF" stopOpacity="0.06" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.3" />
          </LinearGradient>
        </Defs>
        <G rotation="18" origin={`${center}, ${center}`}>
          <Rect
            x={center}
            y={center - wedgeWidth / 2}
            width={RADAR_SIZE}
            height={wedgeWidth}
            fill="url(#sweep)"
          />
        </G>
      </Svg>
    </Animated.View>
  );
}

/** 单个装饰头像：错峰入场 + 空闲时上下浮动 */
function DecorAvatar({
  slot,
  index,
  active,
}: {
  slot: (typeof DECOR_SLOTS)[number];
  index: number;
  active: boolean;
}) {
  const floatOffset = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      floatOffset.set(0);
      return;
    }
    floatOffset.set(
      withDelay(
        1000 + index * 180,
        withRepeat(
          withSequence(
            withTiming(-AVATAR_FLOAT_Y, {
              duration: 1100,
              easing: Easing.inOut(Easing.ease),
            }),
            withTiming(AVATAR_FLOAT_Y, {
              duration: 1100,
              easing: Easing.inOut(Easing.ease),
            }),
          ),
          -1,
          true,
        ),
      ),
    );
    return () => cancelAnimation(floatOffset);
  }, [active, floatOffset, index]);

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatOffset.get() }],
  }));

  return (
    <Animated.View
      entering={
        active
          ? FadeInUp.delay(120 + index * 90)
              .duration(420)
              .springify()
              .damping(15)
          : undefined
      }
    >
      <Animated.View style={floatStyle}>
        <Image
          source={slot.source}
          style={[
            styles.decorAvatar,
            "bordered" in slot && slot.bordered
              ? styles.decorAvatarBorder
              : null,
            {
              left: slot.left,
              top: slot.top,
              width: slot.size,
              height: slot.size,
              borderRadius: slot.size / 2,
            },
          ]}
          contentFit="cover"
        />
      </Animated.View>
    </Animated.View>
  );
}

/** 复用 prod 一键匹配的雷达视觉；业务倒计时和发布流程由使用页面负责。 */
export function MatchRadar({
  active,
  game,
}: {
  active: boolean;
  game?: Pick<MatchGame, "name" | "iconUrl"> | null;
}) {
  const reducedMotion = useReducedMotion();
  const [foreground, setForeground] = useState(
    AppState.currentState === "active",
  );
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setForeground(state === "active"),
    );
    return () => subscription.remove();
  }, []);
  const animate = active && foreground && !reducedMotion;
  const initial = (game?.name?.trim().charAt(0) || "?").toUpperCase();
  return (
    <View style={styles.radar} accessibilityLabel="圈内大神匹配动画">
      {/* 扫描与波纹独立裁剪，保留圆环边缘的完整头像。 */}
      <View style={styles.radarClip} pointerEvents="none">
        <RadarRings />
        <RadarSweep active={animate} />
        <RadarRipple delay={0} active={animate} />
        <RadarRipple delay={800} active={animate} />
        <RadarRipple delay={1600} active={animate} />
      </View>
      {DECOR_SLOTS.map((slot, index) => (
        <DecorAvatar key={index} slot={slot} index={index} active={animate} />
      ))}
      <View style={styles.logoWrap}>
        {game?.iconUrl ? (
          <Image
            key={game.iconUrl}
            source={{ uri: game.iconUrl }}
            style={styles.logo}
            contentFit="cover"
            accessibilityLabel={game.name}
          />
        ) : (
          <View style={[styles.logo, styles.logoPlaceholder]}>
            <Text style={styles.logoInitial}>{initial}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  radar: {
    width: RADAR_SIZE,
    height: RADAR_SIZE,
    position: "relative",
    overflow: "visible",
  },
  /** 仅裁剪扫描楔形与波纹，避免环缘头像被圆形 mask 切掉 */
  radarClip: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
    borderRadius: RADAR_SIZE / 2,
  },
  ringsSvg: {
    ...StyleSheet.absoluteFill,
  },
  sweepWrap: {
    ...StyleSheet.absoluteFill,
  },
  ripple: {
    position: "absolute",
    width: RADAR_SIZE,
    height: RADAR_SIZE,
    borderRadius: RADAR_SIZE / 2,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.55)",
  },
  decorAvatar: {
    position: "absolute",
    overflow: "hidden",
  },
  decorAvatarBorder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.6)",
  },
  logoWrap: {
    position: "absolute",
    left: 102,
    top: 101,
    width: 76,
    height: 76,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    width: 74.5,
    height: 74.5,
    borderRadius: 37.25,
  },
  logoPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  logoInitial: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: "600",
    color: "#FFFFFF",
  },
});
