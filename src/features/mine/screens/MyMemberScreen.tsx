import {
  ChevronLeft20Regular,
  ChevronRight20Regular,
} from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type TextStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useWindowDimensions } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import PagerView from "react-native-pager-view";

import type { MemberBenefitItem } from "../member-benefits";
import { formatMemberPoints, memberProgressPercent } from "../member-benefits";
import { useMemberPage } from "../hooks/use-member-page";
import { MemberBenefitGrid, MemberBenefitPreview } from "../components/MemberBenefitViews";
import { MemberBenefitCarousel } from "../components/MemberBenefitCarousel";
import { MemberSettingsSheet } from "../components/MemberSettingsSheet";
import { MemberGradeNav } from "../components/MemberGradeNav";
import {
  MEMBER_PAGE_THEMES,
  resolveMemberPageTheme,
  type MemberArtwork,
  type MemberPageTheme,
} from "../components/member-page-theme";
import { ScreenHeader } from "@/shared/ui/ScreenHeader";
import { getDDinProStyle } from "@/shared/theme/typography";
import { APP_LINKS } from "@/core/config/links";
import { openInAppWebView } from "@/shared/navigation/open-web-view";

// 头部按设计稿 375 宽画布排布（坐标单位 pt），整体随屏宽等比缩放
const DESIGN_WIDTH = 375;
// 设计稿状态栏高度：头部相对导航栏下沿定位，真机状态栏比它高/低时整体平移
const DESIGN_STATUS_BAR_HEIGHT = 44;
const HERO_HEIGHT = 235;
const GLOW_TOP = 171;
const GLOW_HEIGHT = 80;
// 未拿到等级信息前的中性底色，避免先闪一帧默认主题
const NEUTRAL_BG = "#F5F6F7";

/** 头部文案区的展示状态（由页面数据推导，头部组件只按设计坐标渲染） */
type HeroCopy =
  | { kind: "max"; amount: string }
  | { kind: "loading" }
  | { kind: "empty"; text: string }
  | { kind: "error"; message: string }
  | {
      kind: "progress";
      reached: boolean;
      remaining: string;
      targetName: string;
      total: string;
      required: string;
      percent: number | null;
      locked: boolean;
    };

type MemberHeroProps = {
  theme: MemberPageTheme;
  /** 屏宽 / 设计稿宽 */
  scale: number;
  /** 随状态栏高度的平移量 */
  shift: number;
  heightAdjustment: number;
  label: string;
  copy: HeroCopy;
  /** 是否有标题艺术字切图（未收录等级回退为文字） */
  hasTitleArt: boolean;
  gradeName: string;
  showPrev: boolean;
  showNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onRetry: () => void;
};

function HeroArrow({
  direction,
  color,
  scale,
  top = 144,
  onPress,
}: {
  direction: "prev" | "next";
  color: string;
  scale: number;
  top?: number;
  onPress: () => void;
}) {
  // 设计坐标：图标 20x20，距屏幕左右各 8；四周各外扩 12，热区恰好 44pt
  const HIT_SLOP = 12;
  const ICON = 20;
  const iconLeft = (direction === "prev" ? 8 : 347) * scale;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={direction === "prev" ? "查看上一等级" : "查看下一等级"}
      onPress={onPress}
      style={{
        position: "absolute",
        left: iconLeft - HIT_SLOP,
        top: top * scale - HIT_SLOP,
        width: ICON * scale + HIT_SLOP * 2,
        height: ICON * scale + HIT_SLOP * 2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {direction === "prev" ? (
        <ChevronLeft20Regular color={color} width={ICON * scale} height={ICON * scale} />
      ) : (
        <ChevronRight20Regular color={color} width={ICON * scale} height={ICON * scale} />
      )}
    </Pressable>
  );
}

/**
 * 等级头部：光效、勋章（含外溢投影）、倒影、标题艺术字、文案列、切换箭头。
 * 全部元素按设计坐标 × scale 落位，任意屏宽下保持与设计稿一致的构图。
 */
function MemberHero({
  theme,
  scale,
  shift,
  heightAdjustment,
  label,
  copy,
  hasTitleArt,
  gradeName,
  showPrev,
  showNext,
  onPrev,
  onNext,
  onRetry,
}: MemberHeroProps) {
  // 设计坐标 → 屏幕坐标（只含定位字段，可同时用于 View / Image / Text）
  const at = (left: number, top: number) => ({
    position: "absolute" as const,
    left: left * scale,
    top: top * scale,
  });
  const art = (artwork: MemberArtwork) => ({
    ...at(artwork.left, artwork.top),
    width: artwork.width * scale,
    height: artwork.height * scale,
  });
  const copyAt = (top: number): TextStyle => ({
    position: "absolute",
    left: 32 * scale,
    top: top * scale,
    fontSize: 11 * scale,
    lineHeight: 16 * scale,
  });
  // 字号 / 行高随缩放系数
  const text = (size: number, line: number): TextStyle => ({
    fontSize: size * scale,
    lineHeight: line * scale,
  });
  const reflection = theme.reflection;

  const renderCopy = () => {
    switch (copy.kind) {
      case "max":
        return (
          <>
            <Text allowFontScaling={false} style={[styles.heroText, copyAt(168), { color: theme.heroLabelColor }]}>
              已达到最高等级
            </Text>
            <Text
              allowFontScaling={false}
              style={[styles.heroText, copyAt(185), styles.heroMedium, { color: theme.heroAccumulateColor }]}
            >
              {"累计消费："}
              <Text style={[getDDinProStyle(500), text(12, 16)]}>
                {copy.amount}
              </Text>
              {" 钻石"}
            </Text>
          </>
        );
      case "loading":
        return (
          <Text allowFontScaling={false} style={[styles.heroText, copyAt(168), { color: theme.heroLabelColor }]}>
            正在加载等级进度…
          </Text>
        );
      case "empty":
        return (
          <Text allowFontScaling={false} style={[styles.heroText, copyAt(152), { color: theme.heroLabelColor }]}>
            {copy.text}
          </Text>
        );
      case "error":
        return (
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={[at(32, 168), styles.heroRetryRow]}
          >
            <Text allowFontScaling={false} style={[styles.heroText, text(11, 16), { color: theme.heroLabelColor }]}>
              {copy.message}
            </Text>
            <Text allowFontScaling={false} style={[styles.heroText, text(11, 16), styles.heroMedium, { color: theme.sectionTitleColor }]}>
              重试
            </Text>
          </Pressable>
        );
      case "progress":
        return (
          <>
            <Text allowFontScaling={false} style={[styles.heroText, copyAt(168), { color: theme.heroLabelColor }]}>
              {copy.reached ? (
                `已达到${copy.targetName}`
              ) : (
                <>
                  {theme.key === "silver" ? "还差" : "还差 "}
                  <Text style={getDDinProStyle(400)}>{copy.remaining}</Text>
                  {theme.key === "silver" ? `元进阶到${copy.targetName}` : copy.locked ? " 元可解锁该等级" : ` 元进阶到${copy.targetName}`}
                </>
              )}
            </Text>
            <View style={[at(32, 188), styles.progressTrack, { width: 120 * scale, height: 3 * scale, borderRadius: 1.5 * scale, backgroundColor: theme.progressTrack }]}>
              {copy.percent !== null && copy.percent > 0 ? (
                <LinearGradient
                  colors={theme.progressFill}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={{
                    width: (120 * Math.min(copy.percent, 100)) / 100 * scale,
                    height: 3 * scale,
                    borderRadius: 1.5 * scale,
                  }}
                />
              ) : null}
            </View>
            <Text
              allowFontScaling={false}
              style={[styles.heroText, copyAt(195), text(10, 14), { color: theme.heroLabelColor }, getDDinProStyle(400)]}
            >
              {`${copy.total} / ${copy.required}`}
            </Text>
          </>
        );
    }
  };

  return (
    <View style={{ height: HERO_HEIGHT * scale + heightAdjustment, marginTop: shift }}>
      <Image
        source={theme.glowImage}
        cachePolicy="none"
        contentFit="fill"
        style={{
          ...at(0, GLOW_TOP),
          width: DESIGN_WIDTH * scale,
          height: GLOW_HEIGHT * scale,
        }}
      />
      {reflection && !theme.reflectionAboveMedal ? (
        <Image source={reflection.source} cachePolicy="none" contentFit="fill" style={art(reflection)} />
      ) : null}
      <Image source={theme.medal.source} cachePolicy="none" contentFit="fill" style={art(theme.medal)} />
      {reflection && theme.reflectionAboveMedal ? (
        <Image source={reflection.source} cachePolicy="none" contentFit="fill" style={art(reflection)} />
      ) : null}
      {label ? <Text allowFontScaling={false} style={[styles.heroText, copyAt(96), { color: theme.heroLabelColor }]}>{label}</Text> : null}
      {hasTitleArt ? (
        <Image source={theme.title.source} cachePolicy="none" contentFit="fill" style={art(theme.title)} />
      ) : (
        <Text
          allowFontScaling={false}
          style={[at(33, 112), styles.titleFallback, text(28, 34), { color: theme.sectionTitleColor }]}
        >
          {gradeName}
        </Text>
      )}
      {renderCopy()}
      {showPrev ? (
        <HeroArrow direction="prev" color={theme.arrowColor} scale={scale} onPress={onPrev} />
      ) : null}
      {showNext ? (
        <HeroArrow direction="next" color={theme.arrowColor} scale={scale} top={theme.key === "silver" ? 149 : undefined} onPress={onNext} />
      ) : null}
    </View>
  );
}

function MemberGradePage({ gradeId, onSelectGrade }: { gradeId?: string; onSelectGrade: (id: string) => void }) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { width: windowWidth } = useWindowDimensions();
  const [canvasWidth, setCanvasWidth] = useState(windowWidth);
  const page = useMemberPage(gradeId);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [carousel, setCarousel] = useState<{ items: MemberBenefitItem[]; index: number } | null>(null);
  const openBenefit = (items: MemberBenefitItem[], benefit: MemberBenefitItem) => {
    const index = items.findIndex((item) => String(item.id) === String(benefit.id));
    if (index >= 0) {
      setCarousel({ items, index });
    }
  };

  const resolved = page.selectedGrade ? resolveMemberPageTheme(page.selectedGrade) : null;
  // 未收录等级（服务端新增且设计未出图）沿用黄金主题，标题回退为文字
  const theme = resolved ?? MEMBER_PAGE_THEMES[0];
  // 尚未拿到等级信息时不渲染主题素材，避免先闪一帧默认主题
  const themeReady = page.selectedGrade !== null;
  const navTitleColor = themeReady ? theme.navTitleColor : "#0A0A0A";

  const scale = canvasWidth / DESIGN_WIDTH;
  // 状态栏比设计稿（44）高/低时，头部整体随导航栏下沿平移，保持与导航的相对位置
  const isSilver = theme.key === "silver";
  const standardHeroShift = insets.top - DESIGN_STATUS_BAR_HEIGHT + Math.max(0, 88 - 78 * scale) + 4 * scale;
  const heroShift = isSilver
    ? insets.top + 44 - 88 * scale
    : standardHeroShift;
  const headerActionLabel = isSilver ? "权益使用" : "等级规则";
  const openGradeRules = () => openInAppWebView(APP_LINKS.memberGradeRules, "等级规则");
  const openSettings = () => setSettingsVisible(true);

  const selectedVisibleIndex = page.selectedIndex;
  const selectedIsCurrent = !page.selectedIsLocked && page.selectedIndex === page.currentIndex;

  const goOffset = (offset: number) => {
    const next = page.visibleGrades[selectedVisibleIndex + offset];
    if (next) {
      onSelectGrade(String(next.id));
    }
  };

  const heroLabel = page.selectedIsLocked
    ? "未解锁"
    : selectedIsCurrent
      ? "当前等级"
      : "";

  const heroCopy: HeroCopy = (() => {
    if (page.selectedIndex < page.currentIndex) {
      return { kind: "empty", text: "你已超越该等级" };
    }
    if (!page.targetGrade) {
      // 选中为已拥有等级却取不到进度目标：满级展示累计消费，否则提示目录异常
      const isMaxGrade =
        page.selectedGrade?.maxWealth === null || page.selectedGrade?.maxWealth === undefined;
      return isMaxGrade
        ? { kind: "max", amount: formatMemberPoints(page.info?.totalWealth ?? "0") }
        : { kind: "empty", text: "暂无下一等级信息" };
    }
    if (page.progressError) {
      return { kind: "error", message: page.progressError };
    }
    const progress = page.progress;
    if (!progress) {
      return { kind: "loading" };
    }
    return {
      kind: "progress",
      locked: page.selectedIsLocked,
      reached: progress.reached,
      remaining: formatMemberPoints(progress.remainingWealth),
      targetName: progress.targetGrade.gradeName,
      total: formatMemberPoints(progress.totalWealth),
      required: formatMemberPoints(progress.requiredWealth),
      percent: memberProgressPercent(progress.totalWealth, progress.requiredWealth),
    };
  })();

  const renderFeedback = (message: string, action?: { label: string; onPress: () => void }, loading = false) => (
    <View style={styles.feedback}>
      {loading ? <ActivityIndicator color="#999999" /> : null}
      <Text style={styles.feedbackText}>{message}</Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} style={styles.feedbackButton}>
          <Text style={styles.feedbackButtonText}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  const renderBenefits = () => {
    const benefits = page.benefits;
    if (page.benefitsLoading) {
      return renderFeedback("正在加载会员权益…", undefined, true);
    }
    if (page.benefitsError) {
      return renderFeedback(page.benefitsError, { label: "重新加载", onPress: page.reloadSelection });
    }
    if (!benefits || (benefits.gradeBenefits.length === 0 && benefits.otherBenefits.length === 0)) {
      return renderFeedback("暂无可展示权益");
    }
    if (page.selectedIsLocked) {
      // 浏览未解锁等级时展示该等级的完整权益，均保持未解锁样式。
      return (
        <>
          <View style={styles.sectionWrap}>
          <View style={styles.lockedHeader}>
            <Text numberOfLines={1} style={[styles.groupTitle, styles.lockedTitle, { color: theme.sectionTitleColor }]}>
              {`${page.selectedGrade?.gradeName ?? ""}权益`}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => setSettingsVisible(true)} style={styles.lockedSettings}>
              <Text style={{ color: theme.settingsColor, fontSize: 12, lineHeight: 18, fontWeight: "500" }}>权益设置</Text>
              <ChevronRight20Regular color={theme.settingsColor} width={16} height={16} />
            </Pressable>
          </View>
          {benefits.gradeBenefits.length > 0 ? (
              <MemberBenefitGrid
                items={benefits.gradeBenefits}
                litCount={0}
                theme={theme}
                onPressItem={(benefit) => openBenefit([...benefits.gradeBenefits, ...benefits.otherBenefits], benefit)}
              />
          ) : null}
          </View>
          {page.nextGrade ? (
            <MemberBenefitPreview
              title={`${page.nextGrade.gradeName}可解锁`}
              items={page.previewItems}
              theme={theme}
            />
          ) : null}
        </>
      );
    }
    // 已拥有等级：已解锁（点亮）+ 待解锁（置灰）同格展示，下方为下一等级完整权益清单
    return (
      <>
        <View style={styles.sectionWrap}>
          <MemberBenefitGrid
            items={[...benefits.gradeBenefits, ...benefits.otherBenefits]}
            litCount={benefits.gradeBenefits.length}
            theme={theme}
            showHeader
            onPressSettings={openSettings}
            onPressItem={(benefit) => openBenefit([...benefits.gradeBenefits, ...benefits.otherBenefits], benefit)}
          />
        </View>
        {page.nextGrade ? (
          <MemberBenefitPreview
            title={isSilver ? "黄金会员可以解锁" : `${page.nextGrade.gradeName}可解锁`}
            items={page.previewItems}
            theme={theme}
          />
        ) : null}
      </>
    );
  };

  // 档案就绪即可渲染头部；权益加载态只在权益区局部展示
  const pageReady = page.status === "ready";

  return (
    <View
      style={[styles.screen, { backgroundColor: themeReady ? theme.pageBg : NEUTRAL_BG, overflow: "hidden" }]}
      onLayout={(event) => setCanvasWidth(event.nativeEvent.layout.width)}
    >
      {theme.pageBgGradient && themeReady ? (
        <LinearGradient
          colors={theme.pageBgGradient}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: themeReady ? theme.pageBg : NEUTRAL_BG }]} />
      )}
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.canvas}>
          {/* 主题背景：设计尺寸 375x475，铺满屏宽并保持比例 */}
          {themeReady ? (
            <Image key={theme.key} source={theme.bgImage} cachePolicy="none" contentFit="fill" transition={reducedMotion ? 0 : 250} style={styles.bgImage} />
          ) : null}
          {pageReady ? (
            <>
              <View>
                <MemberHero
                  key={theme.key}
                  theme={theme}
                  scale={scale}
                  shift={heroShift}
                  heightAdjustment={standardHeroShift - heroShift}
                  label={heroLabel}
                  copy={heroCopy}
                  hasTitleArt={resolved !== null}
                  gradeName={page.selectedGrade?.gradeName ?? ""}
                  showPrev={selectedVisibleIndex > 0}
                  showNext={selectedVisibleIndex < page.visibleGrades.length - 1}
                  onPrev={() => goOffset(-1)}
                  onNext={() => goOffset(1)}
                  onRetry={page.reloadSelection}
                />
              </View>
              <MemberGradeNav
                visibleGrades={page.visibleGrades}
                selectedIndex={selectedVisibleIndex}
                currentIndex={page.currentIndex}
                theme={theme}
                width={canvasWidth}
                onSelect={onSelectGrade}
              />
              <View style={styles.content}>{renderBenefits()}</View>
            </>
          ) : (
            <View style={styles.stage}>
              {page.status === "loading"
                ? renderFeedback("正在加载会员信息…", undefined, true)
                : renderFeedback(
                    page.infoError || "登录后查看您的会员等级与专享权益",
                    page.status === "relogin"
                      ? { label: "重新登录", onPress: page.relogin }
                      : { label: "重新加载", onPress: page.reloadInfo },
                  )}
            </View>
          )}
        </View>
      </ScrollView>
      {/* 导航区域保留当前等级背景，遮挡向上滚动的内容 */}
      <View pointerEvents="box-none" style={[styles.headerOverlay, { backgroundColor: themeReady ? theme.pageBg : NEUTRAL_BG }]}>
        {themeReady ? (
          <Image key={theme.key} pointerEvents="none" source={theme.bgImage} cachePolicy="none" contentFit="fill" style={styles.bgImage} />
        ) : null}
        <ScreenHeader
          title="我的会员"
          backgroundColor="transparent"
          onBack={() => router.back()}
          backIconColor={navTitleColor}
          titleStyle={{ color: navTitleColor }}
          style={{ paddingTop: insets.top, height: 44 + insets.top }}
          right={
            <Pressable accessibilityRole="button" accessibilityLabel={headerActionLabel} onPress={isSilver ? openSettings : openGradeRules} style={[styles.ruleWrap, isSilver && styles.silverRuleWrap]}>
              <Text style={[styles.ruleText, { color: themeReady ? theme.navRuleColor : "#999999" }]}>
                {headerActionLabel}
              </Text>
            </Pressable>
          }
        />
      </View>
      <MemberSettingsSheet visible={settingsVisible} onClose={() => setSettingsVisible(false)} themeKey={theme.key} />
      {carousel ? (
        <MemberBenefitCarousel items={carousel.items} initialIndex={carousel.index} onClose={() => setCarousel(null)} />
      ) : null}
    </View>
  );
}

export default function MyMemberScreen() {
  const page = useMemberPage();
  const pagerRef = useRef<PagerView>(null);

  const selectGrade = (id: string) => {
    const index = page.visibleGrades.findIndex((grade) => String(grade.id) === id);
    if (index >= 0) {
      pagerRef.current?.setPage(index);
    }
  };

  return (
    <View style={styles.screen}>
      {page.status === "ready" && page.visibleGrades.length > 0 ? (
        <PagerView
          ref={pagerRef}
          style={styles.screen}
          initialPage={Math.max(0, page.selectedIndex)}
          onPageSelected={(event) => {
            const grade = page.visibleGrades[event.nativeEvent.position];
            if (grade) {
              page.selectGrade(String(grade.id));
            }
          }}
        >
          {page.visibleGrades.map((grade) => (
            <View key={String(grade.id)} style={styles.screen} collapsable={false}>
              <MemberGradePage gradeId={String(grade.id)} onSelectGrade={selectGrade} />
            </View>
          ))}
        </PagerView>
      ) : (
        <MemberGradePage onSelectGrade={selectGrade} />
      )}

    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  canvas: { flexGrow: 1 },
  bgImage: { position: "absolute", top: 0, left: 0, right: 0, aspectRatio: 375 / 475 },
  stage: { flexGrow: 1 },
  headerOverlay: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden" },
  heroText: { includeFontPadding: false },
  heroMedium: { fontWeight: "500" },
  titleFallback: { fontWeight: "700" },
  heroRetryRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  progressTrack: { overflow: "hidden" },
  content: { marginTop: 16, gap: 16 },
  sectionWrap: { paddingHorizontal: 16 },
  lockedHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  lockedTitle: { flexShrink: 1 },
  lockedSettings: { flexDirection: "row", alignItems: "center", flexShrink: 0 },
  groupTitle: { fontSize: 14, fontWeight: "600", lineHeight: 20, paddingVertical: 8 },
  feedback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingHorizontal: 24,
    paddingBottom: 80,
  },
  feedbackText: { color: "#666666", fontSize: 14, lineHeight: 20, textAlign: "center" },
  feedbackButton: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#999999",
    borderRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  feedbackButtonText: { color: "#666666", fontSize: 12, lineHeight: 18 },
  ruleWrap: { paddingRight: 16 },
  silverRuleWrap: { paddingRight: 26 },
  ruleText: { fontSize: 12, lineHeight: 18, fontWeight: "500" },
});
