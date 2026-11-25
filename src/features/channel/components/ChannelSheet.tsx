import type { ComponentProps, ReactNode } from "react";
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";

import { BottomSheet } from "@/shared/ui/BottomSheet";

import { channelSheetHeight } from "../channel-sheet-height";

type ChannelSheetProps = Omit<ComponentProps<typeof BottomSheet>, "contentStyle" | "scrollable"> & {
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
 * 仅用于频道大厅内的弹层，其他业务的弹层仍直接使用 BottomSheet。
 */
export function ChannelSheet({ contentStyle, scrollable = false, footer, children, ...props }: ChannelSheetProps) {
  const { height: windowHeight } = useWindowDimensions();
  return (
    <BottomSheet {...props} contentStyle={[{ height: channelSheetHeight(windowHeight) }, contentStyle]}>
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
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  // 撑满底部操作区之上的剩余空间，操作区因此始终贴着面板底部
  scrollArea: { flex: 1 },
  // 内容不足时高度等于内容（顶对齐），超出时收缩到可用高度后滚动
  scroll: { flexGrow: 0, flexShrink: 1 },
  footer: { marginTop: "auto" },
});
