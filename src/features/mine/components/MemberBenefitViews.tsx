import { ChevronRight16Regular } from "@fluentui/react-native-icons";
import { Image, type ImageSource } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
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

// 远程图标是否为 SVG：路径以 .svg 结尾，忽略 query 与 hash（口径同 PC 端 getSvgUrl）
function isSvgUrl(url: string): boolean {
  return /\.svg$/i.test(url.split(/[?#]/, 1)[0] ?? "");
}

/**
 * 权益图标，渲染口径同 PC 端 MembershipBenefitIcon：
 * - SVG 是单色模板图，按主题色填充（点亮 / 未点亮两套色）；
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

/** 圆角图标容器：设计稿为「线性底 + 双径向高光 + 渐变描边」，RN 用三层线性渐变近似 */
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
  return (
    <View style={[styles.iconBox, { borderColor: conf.border }]}>
      <LinearGradient
        colors={conf.base}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[`rgba(255, 255, 255, ${conf.glow})`, "rgba(255, 255, 255, 0)"]}
        start={{ x: 1, y: 0 }}
        end={{ x: 0.2, y: 0.9 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[`rgba(255, 255, 255, ${conf.glow * 0.4})`, "rgba(255, 255, 255, 0)"]}
        start={{ x: 0, y: 1 }}
        end={{ x: 0.7, y: 0.2 }}
        style={StyleSheet.absoluteFill}
      />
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
      <View
        style={[
          styles.gridCard,
          { paddingVertical: theme.gridPaddingY, shadowColor: theme.gridShadow },
        ]}
      >
        <LinearGradient
          colors={theme.gridBg}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {/* 描边为「自上而下渐隐」的渐变描边，RN 以顶部发丝线近似 */}
        <View style={[styles.cardHairline, { backgroundColor: theme.gridBorderTop }]} />
        {rows.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.gridRow}>
            {row.map((benefit, colIndex) => {
              const lit = rowIndex * GRID_COLUMNS + colIndex < litCount;
              const sub = lit ? resolveBenefitSub(benefit) : null;
              return (
                <Pressable
                  key={String(benefit.id)}
                  accessibilityRole="button"
                  accessibilityLabel={benefit.benefitName}
                  onPress={() => onPressItem?.(benefit)}
                  style={styles.gridItem}
                >
                  <BenefitIconBox benefit={benefit} lit={lit} theme={theme} />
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
                      style={[styles.gridSub, { color: theme.iconSubColor }]}
                    >
                      {sub}
                    </Text>
                  ) : null}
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
  );
}

/** 下一等级可解锁：该等级的完整权益清单，横向滑动 */
export function MemberBenefitPreview({
  title,
  items,
  theme,
  onPressItem,
}: {
  title: string;
  items: MemberBenefit[];
  theme: MemberPageTheme;
  onPressItem?: (benefit: MemberBenefitItem) => void;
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
        contentContainerStyle={styles.previewContent}
      >
        {items.map((benefit) => {
          const sub = resolveBenefitSub(benefit);
          return (
            <Pressable
              key={String(benefit.id)}
              accessibilityRole="button"
              accessibilityLabel={benefit.benefitName}
              onPress={() => onPressItem?.(benefit)}
              style={[styles.previewCard, { shadowColor: theme.previewShadow }]}
            >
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
            </Pressable>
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
  gridCard: { borderRadius: 8, overflow: "hidden" },
  cardHairline: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  gridRow: { flexDirection: "row", gap: 8 },
  gridItem: { flex: 1, alignItems: "center", paddingVertical: 8, paddingHorizontal: 4, gap: 8 },
  gridName: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
    textAlign: "center",
    includeFontPadding: false,
  },
  gridSub: { fontSize: 10, lineHeight: 14, textAlign: "center", includeFontPadding: false },
  previewHeader: { paddingHorizontal: 16, paddingVertical: 8 },
  previewContent: { paddingHorizontal: 16, gap: 8 },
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
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 12,
    elevation: 3,
  },
  previewCopy: { alignSelf: "stretch", alignItems: "center", gap: 2 },
  previewName: { fontSize: 12, lineHeight: 18, fontWeight: "500", includeFontPadding: false },
  previewSub: { fontSize: 10, lineHeight: 14, includeFontPadding: false },
});
