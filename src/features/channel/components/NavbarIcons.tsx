import Svg, { Path } from "react-native-svg";

/** 「分享」图标（对齐 Figma 2943:112817 切图：圆弧 + 右上箭头，fluentui Share 造型不符故本地实现） */
export function ShareCircleIcon({ size = 24, color = "#fff" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M20.5 12C20.5 16.6944 16.6944 20.5 12 20.5C7.30558 20.5 3.5 16.6944 3.5 12C3.5 7.30558 7.30558 3.5 12 3.5" stroke={color} strokeWidth={1.4} strokeLinecap="round" />
      <Path d="M20 7H19C16.6703 7 15.5054 7 14.5866 7.3806C13.3614 7.88807 12.3881 8.86144 11.8806 10.0866C11.5 11.0054 11.5 12.1703 11.5 14.5M17.5 9.5L20 7L17.5 4.5" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** 「最小化」图标（对齐 Figma 3178:104836 切图：两条对角收缩箭头） */
export function MinimizeIcon({ size = 24, color = "#fff" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M20 4L14 10M14 5V10H19" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M4 20L10 14M10 19V14H5" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
