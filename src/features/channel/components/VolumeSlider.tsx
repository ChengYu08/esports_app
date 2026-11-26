import { LinearGradient } from "expo-linear-gradient";
import {
  PanResponder,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useCallback, useMemo, useRef, useState } from "react";

/** 设计稿 3308-141517 滑条：轨道高 22、圆角 20；红色渐变填充与轨道等高重合（上下不留边距），填充内部四周留 2 放白色圆钮 18 */
const TRACK_HEIGHT = 22;
const TRACK_RADIUS = 20;
/** 填充内部留给圆钮的内边距（设计稿填充 padding 2）：圆钮始终位于填充右端内侧 2 处 */
const TRACK_PADDING = 2;
const KNOB_SIZE = 18;

type VolumeSliderProps = {
  /** 当前值（受控），范围 [min, max] */
  value: number;
  min?: number;
  max?: number;
  /** 拖动/点击轨道时回调步进取整后的值 */
  onChange: (value: number) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
};

/** 音量滑条：品牌红渐变填充 + 白色圆钮，支持点击跳变与拖动连续调节 */
export function VolumeSlider({
  value,
  min = 0,
  max = 100,
  onChange,
  disabled = false,
  accessibilityLabel,
}: VolumeSliderProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const trackRef = useRef<View | null>(null);
  // 拖动中跳过受控值同步：回调链路（SDK→状态→回传）有延迟，直接跟手势走更顺滑
  const draggingRef = useRef(false);
  const [dragRatio, setDragRatio] = useState(0);
  // 轨道在窗口中的横向偏移。不能用 locationX 计算拖动位置：它相对“手指按下的最深层子视图”
  // （圆钮 18px / 红色填充层），在圆钮上起手时 locationX 只有 0-18，值会瞬间跌回 0，
  // 表现为拖不动、圆钮跟不上手、拖不到两端；改用 pageX - 轨道窗口偏移，跨端稳定
  const trackPageXRef = useRef<number | null>(null);

  const span = Math.max(1, max - min);
  // 圆钮中心可移动行程：[PAD + KNOB/2, trackW - PAD - KNOB/2]
  const usableSpan = Math.max(0, trackWidth - TRACK_PADDING * 2 - KNOB_SIZE);
  const ratio = draggingRef.current ? dragRatio : Math.max(0, Math.min(1, (value - min) / span));
  const fillWidth = KNOB_SIZE + TRACK_PADDING * 2 + ratio * usableSpan;
  const knobLeft = fillWidth - TRACK_PADDING - KNOB_SIZE;

  const emitValue = useCallback(
    (touchX: number) => {
      if (usableSpan <= 0) return;
      const next = Math.max(0, Math.min(1, (touchX - TRACK_PADDING - KNOB_SIZE / 2) / usableSpan));
      setDragRatio(next);
      onChange(Math.round(min + next * span));
    },
    [min, onChange, span, usableSpan],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: (event) => {
          if (disabled) {
            return;
          }
          draggingRef.current = true;
          // 起手时实测轨道的窗口坐标，本次拖动全程沿用（拖动期间手势归滑条、设置面板不会同时滚动，不会漂移）；
          // measureInWindow 是异步回调，返回前一两帧的 move 事件会被丢弃，肉眼不可感知
          trackRef.current?.measureInWindow((x) => {
            trackPageXRef.current = x;
            emitValue(event.nativeEvent.pageX - x);
          });
        },
        onPanResponderMove: (event) => {
          if (disabled) {
            return;
          }
          const originX = trackPageXRef.current;
          if (originX == null) {
            return;
          }
          emitValue(event.nativeEvent.pageX - originX);
        },
        onPanResponderRelease: () => {
          draggingRef.current = false;
          trackPageXRef.current = null;
        },
        onPanResponderTerminate: () => {
          draggingRef.current = false;
          trackPageXRef.current = null;
        },
      }),
    [disabled, emitValue],
  );

  function handleLayout(event: LayoutChangeEvent) {
    setTrackWidth(event.nativeEvent.layout.width);
  }

  const step = Math.max(1, Math.round(span / 10));

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="adjustable"
      accessibilityValue={{ min, max, now: value }}
      onAccessibilityAction={(event) => {
        const delta = event.nativeEvent.actionName === "increment" ? step : -step;
        onChange(Math.max(min, Math.min(max, value + delta)));
      }}
      ref={trackRef}
      onLayout={handleLayout}
      style={[styles.track, disabled && styles.disabled]}
      {...panResponder.panHandlers}
    >
      <LinearGradient
        colors={["#FF1F2E", "#FF1F69"]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[styles.fill, { width: fillWidth }]}
      >
        <View style={[styles.knob, { left: knobLeft }]} />
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: TRACK_HEIGHT,
    borderRadius: TRACK_RADIUS,
    backgroundColor: "#E9E9EB",
    justifyContent: "center",
    overflow: "hidden",
  },
  fill: {
    position: "absolute",
    left: 0,
    // 上下贴满轨道：红色填充与灰色轨道完全重合，不留内部边距
    top: 0,
    bottom: 0,
    borderRadius: TRACK_RADIUS,
  },
  knob: {
    position: "absolute",
    // 圆钮 18 在 22 高的填充内上下各留 2（即填充的内边距）
    top: TRACK_PADDING,
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    borderRadius: KNOB_SIZE / 2,
    backgroundColor: "#FFFFFF",
  },
  disabled: { opacity: 0.5 },
});
