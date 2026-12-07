import { ChevronRight16Regular } from "@fluentui/react-native-icons";
import MaskedView from "@react-native-masked-view/masked-view";
import { Image, type ImageSource } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useId } from "react";
import Svg, { Defs, LinearGradient as SvgLinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ImageStyle,
  type StyleProp,
} from "react-native";

import type { MemberBenefit } from "../api/member.api";
import type { MemberBenefitItem } from "../member-benefits";
import { resolveBenefitIcon } from "./member-benefit-icons";
import type { MemberPageTheme } from "./member-page-theme";

// 宫格列数：设计稿一行 4 个权益
const GRID_COLUMNS = 4;

const ICON_HIGHLIGHTS = {
  gold: "#F2C27C",
  platinum: "#7CB7F2",
  blue: "#7CA3F2",
  purple: "#72559B",
  black: "#FDF4E8",
} as const;

// 远程图标是否为 SVG：路径以 .svg 结尾，忽略 query 与 hash（口径同 PC 端 getSvgUrl）
function isSvgUrl(url: string): boolean {
  return /\.svg$/i.test(url.split(/[?#]/, 1)[0] ?? "");
}

/**
 * 权益图标，渲染口径同 PC 端 MembershipBenefitIcon：
 * - SVG 是模板图，点亮时按主题绘制渐变，未点亮时使用主题灰色；
 * - 位图原样展示，未点亮时降低不透明度（PC 用 grayscale 滤镜去色，RN 无原生去色）；
 * - 接口未下发图标时用本地同名兜底 SVG，同样按主题色填充。
 * 点亮与未点亮复用同一份图片资源，只切换着色。
 */
function BenefitIcon({
  benefit,
  lit,
  theme,
  size,
}: {
  benefit: MemberBenefit;
  lit: boolean;
  theme: MemberPageTheme;
  size: number;
}) {
  const remote = benefit.iconUrl?.trim() ?? "";
  const isSvg = remote ? isSvgUrl(remote) : true;
  const source: ImageSource = remote
    ? { uri: remote }
    : resolveBenefitIcon(benefit.benefitName);
  const style: StyleProp<ImageStyle>[] = [{ width: size, height: size }];
  if (!lit && (!isSvg || theme.iconUnlitOpacity < 1)) {
    style.push({ opacity: theme.iconUnlitOpacity });
  }
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (isSvg && lit) {
    const purple = theme.key === "purple";
    const highlight = ICON_HIGHLIGHTS[theme.key];
    return (
      <MaskedView
        style={{ width: size, height: size }}
        maskElement={<Image source={source} contentFit="contain" tintColor="#FFFFFF" style={{ width: size, height: size }} />}
      >
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Defs>
            <SvgLinearGradient id={`${id}base`} gradientUnits="userSpaceOnUse" x1="18.1293" y1="2.27688" x2="2.55485" y2="21.1045">
              <Stop offset="0" stopColor="#F4F0FF" />
              <Stop offset="1" stopColor="#8887B3" />
            </SvgLinearGradient>
            <RadialGradient id={`${id}low`} gradientUnits="userSpaceOnUse" cx={purple ? 4.33479 : 3} cy={purple ? 0.0618647 : 21.3814} rx={purple ? 9.74 : 13} ry={purple ? 10.3 : 13}>
              <Stop offset="0" stopColor={highlight} stopOpacity={purple ? 0.5 : 0.6} />
              <Stop offset="1" stopColor={highlight} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id={`${id}high`} gradientUnits="userSpaceOnUse" cx="20.3203" cy="2" rx="13" ry="13">
              <Stop offset="0" stopColor={highlight} />
              <Stop offset="1" stopColor={highlight} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="24" height="24" fill={purple ? `url(#${id}base)` : theme.iconLitColor} />
          <Rect width="24" height="24" fill={`url(#${id}low)`} />
          {theme.key !== "blue" && !purple ? <Rect width="24" height="24" fill={`url(#${id}high)`} /> : null}
        </Svg>
      </MaskedView>
    );
  }
  return (
    <Image
      source={source}
      contentFit="contain"
      // 位图不着色；SVG 按主题色填充
      tintColor={isSvg ? (lit ? theme.iconLitColor : theme.iconUnlitColor) : undefined}
      style={style}
    />
  );
}

/** 圆角图标容器：线性底色叠加设计稿中的径向高光 */
function BenefitIconBox({
  benefit,
  lit,
  theme,
}: {
  benefit: MemberBenefit;
  lit: boolean;
  theme: MemberPageTheme;
}) {
  const conf = lit ? theme.iconLit : (theme.iconUnlit ?? theme.iconLit);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const light = theme.key === "gold" || theme.key === "platinum";
  const blackLit = theme.key === "black" && lit;
  const highlight = blackLit ? "#FFF8E3" : "#FFFFFF";
  return (
    <View style={[styles.iconBox, { borderColor: conf.border }]}>
      <LinearGradient
        colors={conf.base}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Svg pointerEvents="none" width="41" height="41" viewBox="0 0 41 41" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`${id}top`} gradientUnits="userSpaceOnUse" cx={blackLit ? 41 : light ? 34.594 : 38.5} cy={blackLit ? 0 : light ? 6.4062 : 4} rx={blackLit ? 33.34 : light ? 19.93 : 24.42} ry={blackLit ? 33.34 : light ? 19.93 : 24.42}>
            <Stop offset="0" stopColor={highlight} stopOpacity={conf.glow} />
            <Stop offset="1" stopColor={highlight} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`${id}bottom`} gradientUnits="userSpaceOnUse" cx="0" cy={light ? 41 : 25.993} rx={light ? 29 : 20} ry={light ? 29 : 20}>
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={light ? 0.2 : 0.08} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="41" height="41" fill={`url(#${id}top)`} />
        {!blackLit ? <Rect width="41" height="41" fill={`url(#${id}bottom)`} /> : null}
      </Svg>
      <BenefitIcon benefit={benefit} lit={lit} theme={theme} size={24} />
    </View>
  );
}

/** 已解锁权益的副文案：优先 subDescription，未配置且 comingSoon 时展示“敬请期待”（同 PC 端） */
function resolveBenefitSub(benefit: MemberBenefit): string | null {
  const sub = benefit.subDescription?.trim();
  if (sub) {
    return sub;
  }
  return benefit.comingSoon ? "敬请期待" : null;
}

/**
 * 权益宫格：一行 4 列自动换行，不足一行补空位保持列对齐。
 * 前 litCount 个为已解锁（点亮容器 + 主题色图标 + 副文案），
 * 其余为待解锁（灰色容器 + 文字降透明度）；锁定等级分组传 litCount=0 即全部置灰。
 */
export function MemberBenefitGrid({
  items,
  litCount,
  theme,
  showHeader,
  onPressItem,
  onPressSettings,
}: {
  items: MemberBenefit[];
  litCount: number;
  theme: MemberPageTheme;
  showHeader?: boolean;
  onPressSettings?: () => void;
  onPressItem?: (benefit: MemberBenefitItem) => void;
}) {
  const rows: MemberBenefit[][] = [];
  for (let i = 0; i < items.length; i += GRID_COLUMNS) {
    rows.push(items.slice(i, i + GRID_COLUMNS));
  }
  return (
    <View>
      {showHeader ? (
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.sectionTitleColor }]}>
            {`等级权益 ${litCount}/${items.length}`}
          </Text>
          <Pressable accessibilityRole="button" onPress={onPressSettings} style={styles.sectionExtra}>
            <Text style={[styles.settingsText, { color: theme.settingsColor }]}>权益设置</Text>
            <ChevronRight16Regular color={theme.settingsColor} width={16} height={16} />
          </Pressable>
        </View>
      ) : null}
      <View style={[styles.cardShadow, { boxShadow: `0px 4px 24px 0px ${theme.gridShadow}` }]}>
      <View style={[styles.gridCard, { paddingVertical: theme.gridPaddingY }]}>
        <LinearGradient
          colors={theme.gridBg}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {rows.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.gridRow}>
            {row.map((benefit, colIndex) => {
              const lit = rowIndex * GRID_COLUMNS + colIndex < litCount;
              const sub = resolveBenefitSub(benefit);
              return (
                <Pressable
                  key={String(benefit.id)}
                  accessibilityRole="button"
                  accessibilityLabel={benefit.benefitName}
                  onPress={() => onPressItem?.(benefit)}
                  style={styles.gridItem}
                >
                  <BenefitIconBox benefit={benefit} lit={lit} theme={theme} />
                  <View style={styles.gridCopy}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.gridName,
                      {
                        color: theme.iconNameColor,
                        opacity: lit ? 1 : theme.unlitNameOpacity,
                      },
                    ]}
                  >
                    {benefit.benefitName}
                  </Text>
                  {sub ? (
                    <Text
                      numberOfLines={1}
                      style={[styles.gridSub, { color: theme.iconSubColor, opacity: lit ? 1 : theme.unlitNameOpacity }]}
                    >
                      {sub}
                    </Text>
                  ) : null}
                  </View>
                </Pressable>
              );
            })}
            {Array.from({ length: GRID_COLUMNS - row.length }, (_, emptyIndex) => (
              <View key={`empty-${emptyIndex}`} style={styles.gridItem} />
            ))}
          </View>
        ))}
      </View>
      </View>
    </View>
  );
}

/** 下一等级可解锁：该等级的完整权益清单，横向滑动 */
export function MemberBenefitPreview({
  title,
  items,
  theme,
}: {
  title: string;
  items: MemberBenefit[];
  theme: MemberPageTheme;
}) {
  if (items.length === 0) {
    return null;
  }
  return (
    <View>
      <View style={styles.previewHeader}>
        <Text style={[styles.sectionTitle, { color: theme.sectionTitleColor }]}>{title}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.previewScroll}
        contentContainerStyle={styles.previewContent}
      >
        {items.map((benefit) => {
          const sub = resolveBenefitSub(benefit);
          return (
            <View
              key={String(benefit.id)}
              style={[styles.previewShadow, { boxShadow: `0px 4px 24px 0px ${theme.previewShadow}` }]}
            >
              <View style={styles.previewCard}>
              <LinearGradient
                colors={theme.previewBg}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={[styles.cardHairline, { backgroundColor: theme.previewBorderTop }]} />
              {/* 设计稿预览卡内为裸图标 32x32（无圆角容器） */}
              <BenefitIcon benefit={benefit} lit theme={theme} size={32} />
              <View style={styles.previewCopy}>
                <Text
                  numberOfLines={1}
                  style={[styles.previewName, { color: theme.iconNameColor }]}
                >
                  {benefit.benefitName}
                </Text>
                {sub ? (
                  <Text
                    numberOfLines={1}
                    style={[styles.previewSub, { color: theme.iconSubColor }]}
                  >
                    {sub}
                  </Text>
                ) : null}
              </View>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  iconBox: {
    width: 41,
    height: 41,
    borderRadius: 12,
    borderWidth: 0.5,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  sectionTitle: { fontSize: 14, fontWeight: "600", lineHeight: 20 },
  sectionExtra: { flexDirection: "row", alignItems: "center" },
  settingsText: { fontSize: 12, lineHeight: 18, fontWeight: "500" },
  gridCard: { borderRadius: 8, overflow: "hidden", rowGap: 8 },
  cardShadow: { borderRadius: 8 },
  cardHairline: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  gridRow: { flexDirection: "row", gap: 8 },
  gridItem: { flex: 1, alignItems: "center", paddingVertical: 8, paddingHorizontal: 4, gap: 8 },
  gridCopy: { alignSelf: "stretch", alignItems: "center" },
  gridName: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
    textAlign: "center",
    includeFontPadding: false,
  },
  gridSub: { fontSize: 10, lineHeight: 14, textAlign: "center", includeFontPadding: false },
  previewHeader: { paddingHorizontal: 16, paddingVertical: 8 },
  previewScroll: { marginVertical: -24 },
  previewContent: { paddingHorizontal: 16, paddingVertical: 24, gap: 8 },
  previewShadow: { width: 90, height: 97, borderRadius: 8 },
  previewCard: {
    width: 90,
    height: 97,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    overflow: "hidden",
  },
  previewCopy: { alignSelf: "stretch", alignItems: "center" },
  previewName: { fontSize: 12, lineHeight: 18, fontWeight: "500", includeFontPadding: false },
  previewSub: { fontSize: 10, lineHeight: 14, includeFontPadding: false },
});
