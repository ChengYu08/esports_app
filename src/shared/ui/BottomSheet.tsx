import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { MotionPressable as Pressable } from "@/shared/motion/MotionPressable";
import type { ReactNode } from "react";
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { RootSiblingParent } from "react-native-root-siblings";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { triggerMotionHaptic } from "@/shared/motion/haptics";
import { motionDuration, motionEasing, motionSpring } from "@/shared/motion/tokens";

function projectGesture(velocity: number, decelerationRate = 0.998): number {
  "worklet";
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

function rubberbandGesture(
  overshoot: number,
  dimension: number,
  constant = 0.55,
): number {
  "worklet";
  return (
    (overshoot * dimension * constant) /
    (dimension + constant * Math.abs(overshoot))
  );
}

type BottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  onClosed?: () => void;
  /** 安卓返回键的关闭行为，缺省同 onClose；多层弹窗时内层可传自定义处理 */
  onRequestClose?: () => void;
  /**
   * 退场动画结束、Modal 真正卸载后的下一帧回调。
   * iOS 上原生 Modal 呈现与上一个 Modal 的退场同帧竞争会让弹窗卡死，
   * 「先关 A 再开 B」的调用方在此回调里再挂载下一个弹窗。
   */
  onExited?: () => void;
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  backdropStyle?: StyleProp<ViewStyle>;
  dismissOnBackdropPress?: boolean;
  keyboardAvoiding?: boolean;
  /** Enable for forms and static content; lists keep their own scroll container. */
  scrollable?: boolean;
  /** 简单弹层可开启拖拽手柄；复杂列表和表单默认关闭，避免与内容滚动竞争。 */
  enablePanDownToClose?: boolean;
  fullScreen?: boolean;
  /** 已处于原生 Modal 内时使用：保留抽屉交互与动画，但不再创建第二个原生 Modal。 */
  inline?: boolean;
  /** 全屏覆盖内容（如内嵌 AppPrompt），渲染在弹层蒙层之上、与其同处一个原生 Modal 窗口内（iOS 无法叠加两个原生 Modal） */
  overlay?: ReactNode;
};

/** Bottom sheets use the same timing as the club detail filter sheet. */
export function BottomSheet({
  visible,
  onClose,
  onClosed,
  onRequestClose,
  onExited,
  children,
  contentStyle,
  backdropStyle,
  dismissOnBackdropPress = true,
  keyboardAvoiding = false,
  scrollable = false,
  enablePanDownToClose = false,
  fullScreen = false,
  inline = false,
  overlay,
}: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const modalShownRef = useRef(false);
  // 经 ref 读最新回调：退场完成时机在动画回调里，避免闭包拿到旧 props
  const onExitedRef = useRef(onExited);
  useEffect(() => {
    onExitedRef.current = onExited;
  }, [onExited]);
  // 退场序号：卸载后、onExited 派发前弹窗被重新拉起时，作废旧回调
  const exitSeqRef = useRef(0);
  const backdropOpacity = useSharedValue(0);
  const sheetTranslateY = useSharedValue(reducedMotion ? 0 : windowHeight);
  const sheetHeight = useSharedValue(windowHeight);
  const gestureStartY = useSharedValue(0);
  const startEntrance = useCallback(() => {
    cancelAnimation(backdropOpacity);
    cancelAnimation(sheetTranslateY);
    backdropOpacity.set(0);
    sheetTranslateY.set(reducedMotion ? 0 : windowHeight);
    backdropOpacity.set(
      withTiming(1, {
        duration: motionDuration.overlayEnter,
        easing: motionEasing.out,
        reduceMotion: ReduceMotion.System,
      }),
    );
    sheetTranslateY.set(
      withTiming(0, {
        duration: motionDuration.contentEnter,
        easing: motionEasing.sheet,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [backdropOpacity, reducedMotion, sheetTranslateY, windowHeight]);
  // Android 的 Modal 是独立 Dialog 窗口，键盘避让没有可靠的静态公式：
  // 键盘弹出后系统把 Dialog 窗口原生缩小（底边上移），但 JS 布局树的 onLayout /
  // Dimensions 全部停留在旧值，任何用「布局高度」推 pad 的公式都会失真。
  // 实测（调试浮层）：键盘事件 screenY（eY）是准确的键盘顶边；
  // measureInWindow 走原生窗口坐标，返回的是真实的可视底边。
  // 所以用反馈收敛：初始 pad 取「窗口底边到键盘顶边」与键盘高度的较大值，
  // 之后每轮 pad += (sheet 实测底边 − eY)，底边贴住键盘顶边后自然停止。
  // 部分安卓设备的键盘 height 不包含底部导航区，不能把修正值限制在 height 内。
  const keyboardTopRef = useRef<number | null>(null);
  const sheetRef = useRef<View>(null);
  // padding 的镜像 ref：measureInWindow 异步回调里读最新值，state 读到的是旧闭包
  const keyboardPaddingRef = useRef(0);
  const [androidKeyboardPadding, setAndroidKeyboardPadding] = useState(0);
  // 收敛尝试上限：测量异常时防止反馈环不停空转
  const alignAttemptsRef = useRef(0);
  // 键盘弹出后主动触发一次对齐（padding 变化会经 effect 链继续收敛）
  const [alignNonce, setAlignNonce] = useState(0);

  const applyKeyboardPadding = useCallback((next: number) => {
    keyboardPaddingRef.current = next;
    setAndroidKeyboardPadding(next);
  }, []);

  // 对齐收敛环：padding 变化 → effect 重跑 → 实测 sheet 底边 → 修正 padding，
  // 底边贴住键盘顶边（差值 ≤1）后不再 setState，环自然停止
  useEffect(() => {
    if (!keyboardAvoiding || Platform.OS !== "android") {
      return;
    }
    if (keyboardTopRef.current == null || alignAttemptsRef.current >= 8) {
      return;
    }
    alignAttemptsRef.current += 1;
    // 等一帧再测：让上一轮 padding 变化先完成布局提交
    const rafId = requestAnimationFrame(() => {
      const keyboardTop = keyboardTopRef.current;
      if (keyboardTop == null) {
        return;
      }
      sheetRef.current?.measureInWindow((_x, y, _width, height) => {
        const top = keyboardTopRef.current;
        if (top == null) {
          return;
        }
        const delta = y + height - top;
        if (Math.abs(delta) <= 1) {
          return;
        }
        const next = Math.min(
          Math.max(keyboardPaddingRef.current + delta, 0),
          windowHeight,
        );
        if (Math.abs(next - keyboardPaddingRef.current) <= 1) {
          return;
        }
        applyKeyboardPadding(next);
      });
    });
    return () => cancelAnimationFrame(rafId);
  }, [alignNonce, androidKeyboardPadding, applyKeyboardPadding, keyboardAvoiding, windowHeight]);

  useEffect(() => {
    if (!keyboardAvoiding || Platform.OS !== "android") {
      return;
    }
    const showSubscription = Keyboard.addListener(
      "keyboardDidShow",
      (event) => {
        keyboardTopRef.current = event.endCoordinates.screenY;
        alignAttemptsRef.current = 0;
        const keyboardPadding = Math.max(
          event.endCoordinates.height,
          windowHeight - event.endCoordinates.screenY,
          0,
        );
        applyKeyboardPadding(keyboardPadding);
        setAlignNonce((n) => n + 1);
      },
    );
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () => {
      keyboardTopRef.current = null;
      applyKeyboardPadding(0);
    });
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [keyboardAvoiding, applyKeyboardPadding, windowHeight]);

  const completeExit = useCallback(() => {
    modalShownRef.current = false;
    setMounted(false);
    onClosed?.();
    // Modal 卸载提交后的下一帧再派发，保证后续弹窗不会与退场事务竞争。
    const exitSeq = exitSeqRef.current;
    requestAnimationFrame(() => {
      if (exitSeqRef.current !== exitSeq) {
        return;
      }
      onExitedRef.current?.();
    });
  }, [onClosed]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enablePanDownToClose)
        .activeOffsetY([-10, 10])
        .failOffsetX([-16, 16])
        .onStart(() => {
          gestureStartY.set(sheetTranslateY.get());
        })
        .onUpdate((event) => {
          const next = gestureStartY.get() + event.translationY;
          sheetTranslateY.set(
            next >= 0
              ? next
              : rubberbandGesture(next, sheetHeight.get()),
          );
        })
        .onEnd((event) => {
          const projected =
            sheetTranslateY.get() + projectGesture(event.velocityY);
          const shouldClose =
            projected > sheetHeight.get() * 0.35 || event.velocityY > 1200;
          if (shouldClose) {
            sheetTranslateY.set(
              withSpring(
                sheetHeight.get(),
                {
                  ...motionSpring.sheet,
                  dampingRatio: 1,
                  velocity: event.velocityY,
                  overshootClamping: true,
                  reduceMotion: ReduceMotion.System,
                },
                (finished) => {
                  if (finished) {
                    scheduleOnRN(onClose);
                  }
                },
              ),
            );
            return;
          }
          sheetTranslateY.set(
            withSpring(0, {
              ...motionSpring.sheet,
              velocity: event.velocityY,
              reduceMotion: ReduceMotion.System,
            }),
          );
          scheduleOnRN(triggerMotionHaptic, "light");
        }),
    [
      enablePanDownToClose,
      gestureStartY,
      onClose,
      sheetHeight,
      sheetTranslateY,
    ],
  );

  const handleSheetLayout = useCallback(
    (event: LayoutChangeEvent) => {
      sheetHeight.set(event.nativeEvent.layout.height);
    },
    [sheetHeight],
  );

  useEffect(() => {
    if (visible) {
      // 重新拉起使尚未派发的 onExited 失效
      exitSeqRef.current += 1;
      // 等原生 Modal 显示后再启动入场，避免复杂弹窗跳过前半段动画。
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMounted(true);
      if (inline) {
        modalShownRef.current = true;
        startEntrance();
      } else if (modalShownRef.current) {
        startEntrance();
      }
      return;
    }

    if (!mounted) {
      return;
    }
    backdropOpacity.set(
      withTiming(0, {
        duration: motionDuration.overlayExit,
        easing: motionEasing.out,
        reduceMotion: ReduceMotion.System,
      }),
    );
    sheetTranslateY.set(
      withTiming(
        reducedMotion ? 0 : windowHeight,
        {
          duration: motionDuration.contentExit,
          easing: motionEasing.out,
          reduceMotion: ReduceMotion.System,
        },
        (finished) => {
          if (finished) {
            scheduleOnRN(completeExit);
          }
        },
      ),
    );
  // `mounted` must not restart the entrance animation after it is set.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backdropOpacity, completeExit, inline, reducedMotion, sheetTranslateY, startEntrance, visible, windowHeight]);

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity:
      backdropOpacity.get() *
      interpolate(
        sheetTranslateY.get(),
        [0, Math.max(sheetHeight.get(), 1)],
        [1, 0],
        Extrapolation.CLAMP,
      ),
  }));
  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetTranslateY.get() }],
  }));

  if (!mounted) {
    return null;
  }

  const backdrop = (
    <Animated.View
      style={[
        styles.backdrop,
        backdropStyle,
        backdropAnimatedStyle,
        {
          paddingTop: fullScreen ? 0 : insets.top + 12,
          paddingLeft: fullScreen ? 0 : insets.left,
          paddingRight: fullScreen ? 0 : insets.right,
        },
      ]}
    >
      <Pressable
        accessibilityLabel="关闭弹窗"
        disabled={!dismissOnBackdropPress}
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View
        ref={sheetRef}
        onLayout={handleSheetLayout}
        style={[
          styles.sheet,
          contentStyle,
          sheetAnimatedStyle,
        ]}
      >
        {enablePanDownToClose ? (
          <GestureDetector gesture={panGesture}>
            <View accessibilityLabel="下拉关闭弹窗" style={styles.dragHandleTouch}>
              <View style={styles.dragHandle} />
            </View>
          </GestureDetector>
        ) : null}
        {scrollable ? (
          <ScrollView
            style={styles.scroll}
            bounces={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          >
            {children}
          </ScrollView>
        ) : (
          children
        )}
      </Animated.View>
      {overlay ? (
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          {overlay}
        </View>
      ) : null}
    </Animated.View>
  );

  const content = (
    <RootSiblingParent>
      {keyboardAvoiding ? (
        Platform.OS === "android" ? (
          <View
            style={[
              styles.keyboardAvoiding,
              { paddingBottom: androidKeyboardPadding },
            ]}
          >
            {backdrop}
          </View>
        ) : (
          <KeyboardAvoidingView
            behavior="padding"
            style={styles.keyboardAvoiding}
          >
            {backdrop}
          </KeyboardAvoidingView>
        )
      ) : (
        backdrop
      )}
    </RootSiblingParent>
  );

  if (inline) {
    return <View style={StyleSheet.absoluteFill}>{content}</View>;
  }

  return (
    <Modal
      transparent
      animationType="none"
      statusBarTranslucent
      visible
      onShow={() => {
        modalShownRef.current = true;
        if (visible) {
          startEntrance();
        }
      }}
      onRequestClose={onRequestClose ?? onClose}
    >
      {/* Toast 需挂到 Modal 窗口内，否则会被原生 Modal 挡住 */}
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,.35)",
  },
  keyboardAvoiding: { flex: 1 },
  sheet: { maxHeight: "100%", flexShrink: 1, backgroundColor: "#FFF" },
  dragHandleTouch: {
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D8D8DA",
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
});
