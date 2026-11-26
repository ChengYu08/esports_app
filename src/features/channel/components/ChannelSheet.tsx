import type { ComponentProps, ReactNode } from "react";
import { Keyboard, Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";

import { BottomSheet } from "@/shared/ui/BottomSheet";

import { channelSheetHeight } from "../channel-sheet-height";

type ChannelSheetProps = Omit<ComponentProps<typeof BottomSheet>, "contentStyle" | "scrollable" | "keyboardAvoiding"> & {
  contentStyle?: StyleProp<ViewStyle>;
  /**
   * 内容整块可滚（表单类弹层用）：内容不足时顶对齐，超出时滚动。
   * 自带滚动列表的弹层不要开，列表自己收缩滚动。
   */
  scrollable?: boolean;
  /**
   * 底部操作区（取消/完成等按钮）：固定在面板底部、与面板底对齐，不随内容滚动；
   * 内容不足时中间留白。调用方自己留好按钮下方间距（insets.bottom + 16）。
   */
  footer?: ReactNode;
};

/**
 * 频道大厅底部弹层的统一外壳：面板高度固定为窗口高度的 68%，所有弹层等高、不随内容多少变化。
 * 内容不足时在面板内顶对齐，超出时由滚动区滚动：
 * - 自带滚动区的弹层（标题 + 列表）：内层容器用 flex: 1 撑满操作区之上的空间，列表区收缩后滚动；
 * - 表单类整块内容：用 scrollable 让内容区可滚；
 * - 有底部操作按钮的弹层：按钮放进 footer，始终贴着面板底部。
 * 软键盘弹出时面板不上移：键盘避让固定关闭（不接受 keyboardAvoiding），键盘直接盖住面板下半部分，
 * 所以带输入框的弹层要把输入框放在面板上部才能保持可见；点面板空白处收起键盘后，被盖住的底部操作区重新露出。
 * 仅用于频道大厅内的弹层，其他业务的弹层（含支付链路）仍直接使用 BottomSheet，避让行为各自决定。
 */
export function ChannelSheet({ contentStyle, scrollable = false, footer, children, ...props }: ChannelSheetProps) {
  const { height: windowHeight } = useWindowDimensions();
  return (
    <BottomSheet {...props} keyboardAvoiding={false} contentStyle={[{ height: channelSheetHeight(windowHeight) }, contentStyle]}>
      <View style={styles.body} onStartShouldSetResponder={shouldTakeBlankTouch} onResponderRelease={dismissKeyboardOnBlankTap}>
        {scrollable ? (
          <View style={styles.scrollArea}>
            <ScrollView
              style={styles.scroll}
              bounces={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            >
              {children}
            </ScrollView>
          </View>
        ) : children}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </View>
    </BottomSheet>
  );
}

/** 触点是否落在当前聚焦的输入框上；运行时 target 是输入框的原生节点（类型声明仍是数字标签），按 unknown 比较 */
function isOnFocusedInput(event: GestureResponderEvent) {
  const target: unknown = event.target;
  return target === TextInput.State.currentlyFocusedInput();
}

/** 面板空白处的触摸由内容区接管；触点在当前输入框上时不接管，保留输入框自身的光标、选区等原生触摸 */
function shouldTakeBlankTouch(event: GestureResponderEvent) {
  return !isOnFocusedInput(event);
}

/**
 * 点到面板里非当前输入框的区域就收起软键盘。
 * 判定与 ScrollView 在 keyboardShouldPersistTaps="handled" 下的内置逻辑一致：
 * 抬起时的触点仍是当前聚焦的输入框则不收起，避免刚点输入框聚焦就被收起。
 */
function dismissKeyboardOnBlankTap(event: GestureResponderEvent) {
  if (!isOnFocusedInput(event)) {
    Keyboard.dismiss();
  }
}

const styles = StyleSheet.create({
  // 撑满面板内容区，保持子元素原先相对面板的布局；同时作为「点空白收起键盘」的响应者容器
  body: { flex: 1 },
  // 撑满底部操作区之上的剩余空间，操作区因此始终贴着面板底部
  scrollArea: { flex: 1 },
  // 内容不足时高度等于内容（顶对齐），超出时收缩到可用高度后滚动
  scroll: { flexGrow: 0, flexShrink: 1 },
  footer: { marginTop: "auto" },
});
