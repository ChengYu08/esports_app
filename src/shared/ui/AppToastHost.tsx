import { CheckmarkCircle20Filled } from "@fluentui/react-native-icons";
import { RootSiblingPortal } from "react-native-root-siblings";
import { ToastContainer } from "react-native-root-toast";
import { StyleSheet, Text, View } from "react-native";

import { clearGlobalToast, useGlobalToast } from "./app-toast";

// 成功标志提示：绿色对勾 + 白色文案横排（绿色取项目既有的成功色），容器深色圆底仍由 Toast 提供
const successStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  icon: { marginRight: 6 },
  text: { color: "#FFFFFF", fontSize: 15 },
});

// Toast 承载层：层级须盖过频道大厅窗口（90）、悬浮播放器（100）、应用内通知横幅（1000）等根级浮层，
// 否则 Toast 会被更高 zIndex 的浮层压住（ToastContainer 自身定位层不带 zIndex，曾被大厅窗口遮住导致分享无提示）。
// box-none 保证除气泡本身外不拦截点击
const layerStyles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 1001, elevation: 1001 },
});

/** 始终挂载在根布局，Portal 在弹窗出现前绑定应用级容器。 */
export function AppToastHost() {
  const toast = useGlobalToast((state) => state.toast);

  return (
    <RootSiblingPortal>
      {toast ? (
        <View style={layerStyles.layer} pointerEvents="box-none">
          <ToastContainer
            key={toast.id}
            {...toast.options}
            visible
            onHidden={() => {
              clearGlobalToast(toast.id);
              toast.options.onHidden?.();
            }}
          >
            {toast.icon === "success" ? (
              <View style={successStyles.row}>
                <CheckmarkCircle20Filled width={20} height={20} color="#2FC273" style={successStyles.icon} />
                <Text style={successStyles.text}>{toast.message}</Text>
              </View>
            ) : (
              toast.message
            )}
          </ToastContainer>
        </View>
      ) : null}
    </RootSiblingPortal>
  );
}
