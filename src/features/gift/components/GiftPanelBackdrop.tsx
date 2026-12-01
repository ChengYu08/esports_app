import { requireOptionalNativeModule } from "expo";
import { BlurTargetView, BlurView } from "expo-blur";
import type { RefObject } from "react";
import { StyleSheet, View } from "react-native";

const blurAvailable = requireOptionalNativeModule("ExpoBlur") != null;

// Android 从面板下方的内容采样，避免把礼物面板本身纳入模糊目标。
export const GiftBlurTarget = blurAvailable ? BlurTargetView : View;

export function GiftPanelBackdrop({ target, menu = false }: { target?: RefObject<View | null>; menu?: boolean }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip, menu ? styles.menu : styles.panel]}>
      {blurAvailable ? (
        <BlurView blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" intensity={40} tint="default" style={StyleSheet.absoluteFill} />
      ) : null}
      <View style={[StyleSheet.absoluteFill, blurAvailable ? (menu ? styles.menuTint : styles.panelTint) : styles.fallback]} />
      <View style={[StyleSheet.absoluteFill, menu ? styles.menu : styles.panel, styles.innerHighlight]} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  panel: { borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  menu: { borderRadius: 16 },
  panelTint: { backgroundColor: "rgba(37,37,37,0.5)" },
  menuTint: { backgroundColor: "rgba(50,50,50,0.5)" },
  fallback: { backgroundColor: "rgba(37,37,37,0.94)" },
  innerHighlight: { boxShadow: "inset 0px 1px 1px rgba(255,255,255,0.2)" },
});
