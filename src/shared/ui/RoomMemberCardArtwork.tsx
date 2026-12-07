import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { PropMaterial } from "@/shared/prop-material";
import { PropMaterialBackground } from "./PropMaterialBackground";

/** 以 Figma 的 375pt 宽为基准，按实际屏宽缩放外框和 12pt 装饰留边。 */
export function getRoomMemberCardFrame(windowWidth: number, maxHeight: number) {
  const scale = windowWidth / 375;
  return {
    width: windowWidth,
    minHeight: Math.min(446 * scale, maxHeight),
    inset: 12 * scale,
    borderRadius: 32 * scale,
  };
}

export function RoomMemberCardArtwork({ material, frame, fallbackColor, onError }: {
  material: PropMaterial;
  frame: ReturnType<typeof getRoomMemberCardFrame>;
  fallbackColor: string;
  onError?: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {!loaded ? (
        <View style={[StyleSheet.absoluteFill, {
          top: frame.inset,
          right: frame.inset,
          bottom: frame.inset,
          left: frame.inset,
          borderRadius: frame.borderRadius,
          backgroundColor: fallbackColor,
        }]} />
      ) : null}
      <PropMaterialBackground
        material={material}
        fill
        onLoaded={() => setLoaded(true)}
        onError={() => {
          setLoaded(false);
          onError?.();
        }}
      />
    </View>
  );
}
