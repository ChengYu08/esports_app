import { LinearGradient } from "expo-linear-gradient";
import { Fragment } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { getDDinProStyle } from "@/shared/theme/typography";

import type { MemberGrade } from "../api/member.api";
import type { MemberPageTheme } from "./member-page-theme";

// 每档 64 = 刻度 16 + 间距 16 + 连接线 16 + 间距 16（同设计稿）
const PITCH = 64;
const CELL = 16;

function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// 刻度线：1px 宽、自上而下由透明渐实的细线
function GradeTick({ color, height, opacity }: { color: string; height: number; opacity: number }) {
  return (
    <View pointerEvents="none" style={styles.tickBox}>
      <LinearGradient
        colors={[withAlpha(color, 0), color]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={{ width: 1, height, opacity }}
      />
    </View>
  );
}

/**
 * 会员等级导航（V1-Vn）：选中刻度居中，两端渐隐。
 * 序号按可见等级（去掉白银）编号，V1 即目录第二级（同 PC 端 OverviewCard 刻度）。
 */
export function MemberGradeNav({
  visibleGrades,
  selectedIndex,
  currentIndex,
  theme,
  width,
  onSelect,
}: {
  visibleGrades: MemberGrade[];
  /** 选中等级在可见等级中的下标 */
  selectedIndex: number;
  /** 当前等级在可见等级中的下标，白银时为 -1 */
  currentIndex: number;
  theme: MemberPageTheme;
  width: number;
  onSelect: (id: string) => void;
}) {
  const center = width / 2;
  // 选中刻度居中，轨道位置与设计稿各等级页一致
  const trackLeft = center - (selectedIndex * PITCH + CELL / 2);
  // 设计稿遮罩为 linear-gradient(90deg, 透明 0% → 不透明 50% → 透明 100%)，
  // 换算成每个刻度中心处的透明度，逐项渐隐即可，无需再叠底色渐变层。
  const maskAt = (x: number) => Math.max(0, 1 - Math.abs(x - center) / center);

  return (
    <View style={styles.strip}>
      <View style={[styles.track, { left: trackLeft }]}>
        {visibleGrades.map((grade, index) => {
          const cellCenter = trackLeft + index * PITCH + CELL / 2;
          const fade = maskAt(cellCenter);
          const isSelected = index === selectedIndex;
          const tickOpacity = (isSelected ? 1 : index <= currentIndex ? 0.5 : 0.4) * fade;
          return (
            <Fragment key={String(grade.id)}>
              {index > 0 ? (
                <GradeTick
                  color={theme.navTickColor}
                  height={8}
                  opacity={0.4 * maskAt(cellCenter - PITCH / 2)}
                />
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={grade.gradeName}
                hitSlop={{ left: 24, right: 24, top: 10, bottom: 10 }}
                onPress={() => onSelect(String(grade.id))}
                style={styles.cell}
              >
                <GradeTick color={theme.navTickColor} height={16} opacity={tickOpacity} />
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.label,
                    getDDinProStyle(isSelected ? 600 : 500),
                    { color: theme.navTextColor, opacity: (isSelected ? 1 : 0.4) * fade },
                  ]}
                >
                  {`V${index + 1}`}
                </Text>
              </Pressable>
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { height: 36, overflow: "hidden" },
  track: {
    position: "absolute",
    top: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 16,
  },
  cell: { width: CELL, alignItems: "center", gap: 4 },
  tickBox: { width: 16, height: 16, justifyContent: "flex-end", alignItems: "center" },
  label: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    textAlign: "center",
    includeFontPadding: false,
  },
});
