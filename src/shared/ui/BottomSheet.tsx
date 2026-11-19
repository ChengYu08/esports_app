import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import type { ReactNode } from "react";
import { RootSiblingParent } from "react-native-root-siblings";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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
  fullScreen = false,
  inline = false,
  overlay,
}: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const modalShownRef = useRef(false);
  // 经 ref 读最新回调：退场完成时机在动画回调里，避免闭包拿到旧 props
  const onExitedRef = useRef(onExited);
  useEffect(() => {
    onExitedRef.current = onExited;
  }, [onExited]);
  // 退场序号：卸载后、onExited 派发前弹窗被重新拉起时，作废旧回调
  const exitSeqRef = useRef(0);
  const [backdropOpacity] = useState(() => new Animated.Value(0));
  const [sheetTranslateY] = useState(() => new Animated.Value(windowHeight));
  const startEntrance = useCallback(() => {
    backdropOpacity.stopAnimation();
    sheetTranslateY.stopAnimation();
    backdropOpacity.setValue(0);
    sheetTranslateY.setValue(windowHeight);
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdropOpacity, sheetTranslateY, windowHeight]);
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

    if (!mounted) return;
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 160,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: windowHeight,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        modalShownRef.current = false;
        setMounted(false);
        onClosed?.();
        // Modal 卸载提交后的下一帧再派发：调用方接着挂载下一个弹窗，
        // 呈现请求才会落在卸载提交之后的原生事务里
        const exitSeq = exitSeqRef.current;
        requestAnimationFrame(() => {
          if (exitSeqRef.current !== exitSeq) return;
          onExitedRef.current?.();
        });
      }
    });
  // `mounted` must not restart the entrance animation after it is set.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backdropOpacity, inline, onClosed, sheetTranslateY, startEntrance, visible, windowHeight]);

  if (!mounted) return null;

  const backdrop = (
    <Animated.View
      style={[
        styles.backdrop,
        backdropStyle,
        {
          opacity: backdropOpacity,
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
        style={[
          styles.sheet,
          contentStyle,
          { transform: [{ translateY: sheetTranslateY }] },
        ]}
      >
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
  scroll: { flexGrow: 0, flexShrink: 1 },
});
