import Svg, { Path } from "react-native-svg";

/** 「更多」按钮图标（对齐 Figma 3136:152760 切图，三横线菜单样式，fluentui 无对应故本地实现） */
export function MoreMenuIcon({ size = 20, color = "#fff" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <Path d="M3.5 4L16.5 4" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M3.5 10L16.5 10" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M3.5 16L10 16" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M13.5 16H16.5" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
