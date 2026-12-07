import { ChevronRight16Regular } from "@fluentui/react-native-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { getDDinProStyle } from "@/shared/theme/typography";

import type { MemberGrade } from "../api/member.api";
import { useMemberCard } from "../hooks/use-member-card";

const medalGold = require("../../../../assets/mine/member-medal-gold.png");
const medalPlatinum = require("../../../../assets/mine/member-medal-platinum.png");
const medalBlue = require("../../../../assets/mine/member-medal-blue.png");
const medalPurple = require("../../../../assets/mine/member-medal-purple.png");
const medalBlack = require("../../../../assets/mine/member-medal-black.png");
const titleGold = require("../../../../assets/mine/member-title-gold.png");
const titlePlatinum = require("../../../../assets/mine/member-title-platinum.png");
const titleBlue = require("../../../../assets/mine/member-title-blue.png");
const titlePurple = require("../../../../assets/mine/member-title-purple.png");
const titleBlack = require("../../../../assets/mine/member-title-black.png");
const unlockedAllImage = require("../../../../assets/mine/member-unlocked-all.png");
const decoGold = require("../../../../assets/svgs/member-deco-gold.svg");
const decoPlatinum = require("../../../../assets/svgs/member-deco-platinum.svg");
const decoBlue = require("../../../../assets/svgs/member-deco-blue.svg");
const decoPurple = require("../../../../assets/svgs/member-deco-purple.svg");
const decoBlack = require("../../../../assets/svgs/member-deco-black.svg");

type GradientPoint = { x: number; y: number };

type MemberCardTheme = {
  key: "silver" | "gold" | "platinum" | "blue" | "purple" | "black";
  gradeName: string;
  gradeCode: string;
  bgColors: [string, string];
  bgStart: GradientPoint;
  bgEnd: GradientPoint;
  deco: number;
  medal: number;
  medalLayout: { left: number; top: number; width: number; height: number };
  title: number;
  // 黑钻为满级特殊态：无进度条，副文案位置不同
  subTop: number;
  subGap: number;
  textColor: string;
  textColorDim: string;
  progress: {
    track: string;
    fill: [string, string];
    height: number;
    width: number;
  } | null;
};

// 卡片内容按设计稿（351x98）排布，各等级共用
const CARD_HEIGHT = 98;
const TEXT_LEFT = 130;
const TEXT_TOP = 12;
// 装饰花纹按设计稿固定尺寸偏位，超出卡片部分由圆角裁切
const DECO_LAYOUT = { left: -79.66, top: -30.5, width: 325, height: 160 };
// CSS linear-gradient(57deg) 换算为 expo-linear-gradient 端点（基于设计稿 351x98 卡片）
const DIAGONAL_98: { bgStart: GradientPoint; bgEnd: GradientPoint } = {
  bgStart: { x: 0.0846, y: 1.467 },
  bgEnd: { x: 0.9154, y: -0.467 },
};

// 优先按稳定的 gradeCode 选择主题，缺少可识别编码时回退等级名称。
// 未知等级暂不展示。
const THEMES: MemberCardTheme[] = [
  { key: "silver", gradeName: "白银会员", gradeCode: "L1", bgColors: ["#EBF6FF", "#CEE2F2"], ...DIAGONAL_98, medal: require("../../../../assets/mine/member/medal-silver.png"), deco: require("../../../../assets/mine/member/card-deco-silver.svg"), medalLayout: { left: 16, top: 4, width: 90, height: 90 }, title: require("../../../../assets/mine/member/card-title-silver.png"), subTop: 64, subGap: 4, textColor: "#616A80", textColorDim: "rgba(97, 106, 128, 0.6)", progress: { track: "rgba(255, 255, 255, 0.6)", fill: ["#7AA2CB", "#4A7199"], height: 4, width: 197 } },
  {
    key: "gold",
    gradeName: "黄金会员",
    gradeCode: "L2",
    bgColors: ["#FFF5EB", "#F2E3CE"],
    ...DIAGONAL_98,
    medal: medalGold,
    deco: decoGold,
    medalLayout: { left: 16, top: 4, width: 90, height: 90 },
    title: titleGold,
    subTop: 64,
    subGap: 4,
    textColor: "#89746B",
    textColorDim: "rgba(137, 116, 107, 0.6)",
    progress: {
      track: "rgba(253, 250, 243, 0.6)",
      fill: ["#B8724F", "#8D4534"],
      height: 4,
      width: 197,
    },
  },
  {
    key: "platinum",
    gradeName: "铂金会员",
    gradeCode: "L3",
    bgColors: ["#3E6ACA", "#1D418F"],
    bgStart: { x: 1, y: 0.5 },
    bgEnd: { x: 0, y: 0.5 },
    medal: medalPlatinum,
    deco: decoPlatinum,
    medalLayout: { left: 16, top: 4, width: 90.67, height: 109.33 },
    title: titlePlatinum,
    subTop: 64,
    subGap: 4,
    textColor: "#B8C4E7",
    textColorDim: "rgba(184, 196, 231, 0.6)",
    progress: {
      track: "rgba(243, 248, 253, 0.1)",
      fill: ["#7AA2CB", "#D1E7FD"],
      height: 4,
      width: 197,
    },
  },
  {
    key: "blue",
    gradeName: "蓝钻会员",
    gradeCode: "L4",
    bgColors: ["#11223B", "#1F2E59"],
    ...DIAGONAL_98,
    medal: medalBlue,
    deco: decoBlue,
    medalLayout: { left: 16, top: 4, width: 90, height: 107 },
    title: titleBlue,
    subTop: 64,
    subGap: 4,
    textColor: "#E1E9FA",
    textColorDim: "rgba(225, 233, 250, 0.6)",
    progress: {
      track: "rgba(243, 245, 253, 0.1)",
      fill: ["#7A95CB", "#D1E0FD"],
      height: 4,
      width: 197,
    },
  },
  {
    key: "purple",
    gradeName: "紫钻会员",
    gradeCode: "L5",
    bgColors: ["#2D2545", "#21192E"],
    ...DIAGONAL_98,
    medal: medalPurple,
    deco: decoPurple,
    medalLayout: { left: 16, top: 4, width: 90, height: 107 },
    title: titlePurple,
    subTop: 64,
    subGap: 4,
    textColor: "#D8CEF5",
    textColorDim: "rgba(216, 206, 245, 0.6)",
    progress: {
      track: "rgba(243, 245, 253, 0.1)",
      fill: ["#9793FE", "#F9F3EC"],
      height: 4,
      width: 197,
    },
  },
  {
    key: "black",
    gradeName: "黑钻会员",
    gradeCode: "L6",
    bgColors: ["#1F1E1C", "#262019"],
    bgStart: { x: 0, y: 0.5 },
    bgEnd: { x: 1, y: 0.5 },
    medal: medalBlack,
    deco: decoBlack,
    // 素材位图含左右翼溢出区域，原点相对设计框偏移 (-2.88, -0.6)
    medalLayout: { left: 13.12, top: 3.4, width: 95.67, height: 91.33 },
    title: titleBlack,
    subTop: 58,
    subGap: 0,
    textColor: "#F8DCC7",
    textColorDim: "rgba(248, 220, 199, 0.6)",
    progress: null,
  },
];

function resolveTheme(grade: MemberGrade): MemberCardTheme | null {
  return (
    THEMES.find((theme) => theme.gradeCode === grade.gradeCode)
    ?? THEMES.find((theme) => theme.gradeName === grade.gradeName)
    ?? null
  );
}

/** 财富数值千分位格式化（App 端口径：向下取整去掉小数） */
function formatWealth(value: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return value;
  }
  return Math.floor(amount).toLocaleString("en-US");
}

export function MemberGradeCard() {
  const { status, info, progress, unlockedCount, totalCount } = useMemberCard();

  // 未登录 / 未建档 / 接口异常 / 加载中：不渲染。
  // 加载期不占位，依赖启动期预热（prefetchMemberCard）保证进入页面时数据已就绪。
  if (status !== "ready" || !info) {
    return null;
  }
  const isBaseGrade = String(info.currentGrade.id) === String(info.grades[0]?.id);
  const goldGrade = info.grades.find((grade) => grade.gradeCode === "L2" || grade.gradeName === "黄金会员");
  const theme = resolveTheme(info.currentGrade);
  // 服务端新增等级且设计未出图时暂不展示，待补充切图
  if (!theme) {
    return null;
  }

  const total = Number(isBaseGrade ? progress?.totalWealth ?? info.totalWealth ?? "0" : progress?.totalWealth ?? "0");
  const required = Number(isBaseGrade ? progress?.requiredWealth ?? goldGrade?.minWealth ?? "0" : progress?.requiredWealth ?? "0");
  const fillRatio =
    required > 0 ? Math.min(Math.max(total / required, 0), 1) : 0;

  return (
    <View style={styles.wrapper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="我的会员"
        onPress={() => router.push("/my-member")}
        style={({ pressed }) => pressed && styles.cardPressed}
      >
        <View style={[styles.card, { height: CARD_HEIGHT }]}>
        {/* 背景层：渐变底 + 装饰花纹 + 勋章，按卡片圆角裁切 */}
        <View style={styles.clip}>
          <LinearGradient
            colors={theme.bgColors}
            start={theme.bgStart}
            end={theme.bgEnd}
            style={StyleSheet.absoluteFill}
          />
          <Image
            key={`${theme.key}-decoration`}
            source={theme.deco}
            cachePolicy="none"
            contentFit="fill"
            style={[
              styles.deco,
              {
                left: DECO_LAYOUT.left,
                top: DECO_LAYOUT.top,
                width: DECO_LAYOUT.width,
                height: DECO_LAYOUT.height,
              },
            ]}
          />
          <Image
            key={`${theme.key}-medal`}
            source={theme.medal}
            cachePolicy="none"
            contentFit="fill"
            style={[
              styles.medal,
              {
                left: theme.medalLayout.left,
                top: theme.medalLayout.top,
                width: theme.medalLayout.width,
                height: theme.medalLayout.height,
              },
            ]}
          />
        </View>
        {/* 标题 + 已解锁权益行 */}
        <View style={[styles.textBlock, { left: TEXT_LEFT, top: TEXT_TOP }]}>
          <Image key={`${theme.key}-title`} source={theme.title} cachePolicy="none" contentFit="fill" style={styles.title} />
          {theme.key === "black" ? (
            <View style={styles.unlockRow}>
              <Image source={unlockedAllImage} contentFit="fill" style={styles.unlockedAll} />
              <ChevronRight16Regular color="#F8DFBA" width={16} height={16} />
            </View>
          ) : (
            <View style={styles.unlockRow}>
              <View style={styles.unlockTexts}>
                <Text style={[styles.unlockText, { color: theme.textColor }]}>已解锁</Text>
                <Text style={[styles.unlockNumber, getDDinProStyle(500), { color: theme.textColor }]}>
                  {isBaseGrade ? 0 : unlockedCount}<Text style={{ color: theme.key === "silver" ? theme.textColor : theme.textColorDim }}>/{totalCount}</Text>
                </Text>
                <Text style={[styles.unlockText, { color: theme.textColor }]}>项专属权益</Text>
              </View>
              <ChevronRight16Regular color={theme.textColor} width={16} height={16} />
            </View>
          )}
        </View>
        {/* 黑钻为满级特殊态：无进度条，展示累计消费 */}
        {theme.key === "black" ? (
          <View
            style={[
              styles.subBlock,
              { left: TEXT_LEFT, top: theme.subTop, gap: theme.subGap },
            ]}
          >
            <Text style={[styles.maxGradeText, { color: "#ADADA6" }]}>已达到最高等级</Text>
            <Text style={[styles.maxGradeText, { color: "#F8DCC7" }]}>
              {"累计消费："}
              <Text style={[styles.maxGradeNumber, { color: "#F8DCC7" }]}>
                {formatWealth(info.totalWealth)}
              </Text>
              {" 钻石"}
            </Text>
          </View>
        ) : theme.progress ? (
          <View
            style={[
              styles.subBlock,
              { left: TEXT_LEFT, top: theme.subTop, gap: theme.subGap },
            ]}
          >
            <View
              style={[
                styles.barTrack,
                {
                  width: theme.progress.width,
                  height: theme.progress.height,
                  borderRadius: theme.progress.height / 2,
                  backgroundColor: theme.progress.track,
                },
              ]}
            >
              {fillRatio > 0 ? (
                <LinearGradient
                  colors={theme.progress.fill}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={{
                    width: Math.round(theme.progress.width * fillRatio),
                    height: theme.progress.height,
                    borderRadius: theme.progress.height / 2,
                  }}
                />
              ) : null}
            </View>
            <Text style={[styles.progressLabel, { color: theme.textColor }, getDDinProStyle(400)]}>
              {`${formatWealth(String(total))} / ${formatWealth(String(required))}`}
            </Text>
          </View>
        ) : null}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginHorizontal: 12, marginBottom: 8 },
  card: { borderRadius: 12 },
  cardPressed: { opacity: 0.82 },
  clip: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    borderRadius: 12,
    overflow: "hidden",
  },
  deco: { position: "absolute" },
  medal: { position: "absolute" },
  title: { width: 68, height: 24 },
  textBlock: { position: "absolute", gap: 2 },
  unlockRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    // 与设计稿文字行框一致（12/18），保证箭头与切图在行内垂直居中位置准确
    height: 18,
  },
  unlockTexts: { flexDirection: "row", alignItems: "center", gap: 4 },
  unlockText: { fontSize: 12, lineHeight: 18, includeFontPadding: false },
  unlockNumber: { fontSize: 12, lineHeight: 18, includeFontPadding: false },
  unlockedAll: { width: 106.33, height: 11.33 },
  subBlock: { position: "absolute" },
  barTrack: { overflow: "hidden" },
  progressLabel: { fontSize: 11, lineHeight: 14, includeFontPadding: false },
  maxGradeText: { fontSize: 10, lineHeight: 14, includeFontPadding: false },
  maxGradeNumber: { fontSize: 10, lineHeight: 14, includeFontPadding: false },
});
