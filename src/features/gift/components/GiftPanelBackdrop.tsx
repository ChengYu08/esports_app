import { requireOptionalNativeModule } from "expo";
import { BlurTargetView, BlurView } from "expo-blur";
import type { RefObject } from "react";
import { StyleSheet, View } from "react-native";

const blurAvailable = requireOptionalNativeModule("ExpoBlur") != null;

// Android 从面板下方的内容采样，避免把礼物面板本身纳入模糊目标。
export const GiftBlurTarget = blurAvailable ? BlurTargetView : View;

export function GiftPanelBackdrop({ target, variant = "panel" }: {
  target?: RefObject<View | null>;
  variant?: "panel" | "menu" | "footer";
}) {
  const shape = variant === "menu" ? styles.menu : variant === "panel" ? styles.panel : undefined;
  const tint = variant === "panel" ? styles.panelTint : variant === "menu" ? styles.menuTint : styles.footerTint;
  const fallback = variant === "panel" ? styles.panelFallback : styles.fallback;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip, shape]}>
      {blurAvailable ? (
        <BlurView blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" intensity={40} tint={variant === "panel" ? "dark" : "default"} style={StyleSheet.absoluteFill} />
      ) : null}
      <View style={[StyleSheet.absoluteFill, blurAvailable ? tint : fallback]} />
      {variant !== "footer" ? <View style={[StyleSheet.absoluteFill, shape, styles.innerHighlight]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  panel: { borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  menu: { borderRadius: 16 },
  // 保留 80% 不透明度，用深色底和暗色模糊避免礼物区域被系统材质提亮。
  panelTint: { backgroundColor: "rgba(23,25,35,0.8)" },
  menuTint: { backgroundColor: "rgba(50,50,50,0.5)" },
  footerTint: { backgroundColor: "rgba(37,37,37,0.5)" },
  panelFallback: { backgroundColor: "rgba(23,25,35,0.94)" },
  fallback: { backgroundColor: "rgba(37,37,37,0.94)" },
  innerHighlight: { boxShadow: "inset 0px 1px 1px rgba(255,255,255,0.2)" },
});
