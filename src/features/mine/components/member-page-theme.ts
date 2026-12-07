import type { ImageSource } from "expo-image";

const bgGold = require("../../../../assets/mine/member/page-bg-gold.webp");
const bgPlatinum = require("../../../../assets/mine/member/page-bg-platinum.png");
const bgBlue = require("../../../../assets/mine/member/page-bg-blue.webp");
const bgPurple = require("../../../../assets/mine/member/page-bg-purple.webp");
const bgBlack = require("../../../../assets/mine/member/page-bg-black.webp");
const glowGold = require("../../../../assets/mine/member/page-glow-gold.svg");
const glowPlatinum = require("../../../../assets/mine/member/page-glow-platinum.svg");
const glowBlue = require("../../../../assets/mine/member/page-glow-blue.svg");
const glowPurple = require("../../../../assets/mine/member/page-glow-purple.svg");
const glowBlack = require("../../../../assets/mine/member/page-glow-black.svg");
const titleGold = require("../../../../assets/mine/member/page-title-gold.png");
const titlePlatinum = require("../../../../assets/mine/member/page-title-platinum.png");
const titleBlue = require("../../../../assets/mine/member/page-title-blue.png");
const titlePurple = require("../../../../assets/mine/member/page-title-purple.png");
const titleBlack = require("../../../../assets/mine/member/page-title-black.png");
const medalGold = require("../../../../assets/mine/member/page-medal-gold.webp");
const medalPlatinum = require("../../../../assets/mine/member/page-medal-platinum.webp");
const medalBlue = require("../../../../assets/mine/member/page-medal-blue.webp");
const medalPurple = require("../../../../assets/mine/member/page-medal-purple.webp");
const medalBlack = require("../../../../assets/mine/member/page-medal-black.webp");
const reflectPlatinum = require("../../../../assets/mine/member/page-reflect-platinum.webp");
const reflectBlue = require("../../../../assets/mine/member/page-reflect-blue.webp");
const reflectPurple = require("../../../../assets/mine/member/page-reflect-purple.webp");

/**
 * 头部素材在 375 宽设计画布内的几何（单位 pt）。
 * Figma 导出图按「渲染边界」裁切，可能比节点画框大（带出溢出的投影、光晕），
 * 这里的 left/top/width/height 是导出图整图在画布中的真实位置，
 * 由导出图与整页渲染图逐像素匹配得出，不能直接当成画框尺寸使用。
 */
export type MemberArtwork = {
  source: ImageSource;
  left: number;
  top: number;
  width: number;
  height: number;
};

export type MemberPageTheme = {
  key: "silver" | "gold" | "platinum" | "blue" | "purple" | "black";
  gradeName: string;
  gradeCode: string;
  /** 页面底色（黑钻为整页渐变，配合 pageBgGradient） */
  pageBg: string;
  pageBgGradient?: [string, string];
  /** 顶部主题背景图，设计尺寸 375x475，铺满屏宽 */
  bgImage: ImageSource;
  /** 光效层，设计尺寸 375x80 */
  glowImage: ImageSource;
  /** 等级标题艺术字（Alimama 渐变字） */
  title: MemberArtwork;
  /** 勋章（含外溢的投影） */
  medal: MemberArtwork;
  /** 勋章地面倒影（黄金无倒影，黑钻倒影已烤进背景图） */
  reflection?: MemberArtwork;
  /** 倒影是否叠在勋章之上（铂金设计稿中倒影在勋章上层） */
  reflectionAboveMedal?: boolean;
  navTickColor: string;
  navTextColor: string;
  /** 「当前等级/浏览等级」与进阶文案 */
  heroLabelColor: string;
  /** 满级累计消费文案 */
  heroAccumulateColor: string;
  progressTrack: string;
  progressFill: [string, string];
  /** 权益区标题（等级权益 X/N、可解锁标题） */
  sectionTitleColor: string;
  settingsColor: string;
  navTitleColor: string;
  navRuleColor: string;
  arrowColor: string;
  iconNameColor: string;
  iconSubColor: string;
  unlitNameOpacity: number;
  /** 权益图标（SVG 模板图）按主题填充：点亮色 / 未点亮色及其不透明度 */
  iconLitColor: string;
  iconUnlitColor: string;
  iconUnlitOpacity: number;
  /** 点亮图标容器：基础渐变（上→下）+ 高光强度 + 描边近似色 */
  iconLit: { base: [string, string]; glow: number; border: string };
  /** 未点亮图标容器 */
  iconUnlit?: { base: [string, string]; glow: number; border: string };
  /** 权益宫格容器：背景渐变（上→下）+ 顶部发丝线 + 投影 */
  gridBg: [string, string];
  gridBorderTop: string;
  gridShadow: string;
  gridPaddingY: number;
  /** 下一等级可解锁预览卡 */
  previewBg: [string, string];
  previewBorderTop: string;
  previewShadow: string;
};

// 浅色主题（黄金/铂金）共用的图标容器配色
const ICON_LIT_GOLD = { base: ["#F2E4C2", "#F5ECD7"] as [string, string], glow: 0.5, border: "rgba(255, 255, 255, 0.45)" };
const ICON_LIT_PLATINUM = { base: ["#C2DAF2", "#D4E7FA"] as [string, string], glow: 0.5, border: "rgba(255, 255, 255, 0.45)" };
const ICON_UNLIT_LIGHT = {
  base: ["rgba(224, 224, 224, 0.9)", "rgba(224, 224, 224, 0.7)"] as [string, string],
  glow: 0.5,
  border: "rgba(255, 255, 255, 0.45)",
};
const CARD_LIGHT = {
  bg: ["rgba(255, 255, 255, 0.6)", "rgba(255, 255, 255, 0.3)"] as [string, string],
  borderTop: "rgba(255, 255, 255, 0.6)",
};
const CARD_DARK = {
  blue: {
    bg: ["#0F1726", "#101724"] as [string, string],
    borderTop: "#323652",
  },
  purple: {
    bg: ["#161029", "#150F24"] as [string, string],
    borderTop: "#323652",
  },
};

// 优先按稳定的 gradeCode 选择主题，缺少可识别编码时回退等级名称。
export const MEMBER_PAGE_THEMES: MemberPageTheme[] = [
  {
    key: "gold",
    gradeName: "黄金会员",
    gradeCode: "L2",
    pageBg: "#F6F4EE",
    bgImage: bgGold,
    glowImage: glowGold,
    title: { source: titleGold, left: 34.33, top: 119.33, width: 111, height: 26 },
    medal: { source: medalGold, left: 193, top: 78, width: 150, height: 150 },
    navTickColor: "#0A0A0A",
    navTextColor: "#0A0A0A",
    heroLabelColor: "#89746B",
    heroAccumulateColor: "#89746B",
    progressTrack: "rgba(253, 250, 243, 0.6)",
    progressFill: ["#B8724F", "#8D4534"],
    sectionTitleColor: "#401F17",
    settingsColor: "rgba(64, 31, 23, 0.6)",
    navTitleColor: "#0A0A0A",
    navRuleColor: "#7F7F80",
    arrowColor: "rgba(0, 0, 0, 0.4)",
    iconNameColor: "#401F17",
    iconSubColor: "#89746B",
    unlitNameOpacity: 0.25,
    iconLitColor: "#C78844",
    iconUnlitColor: "#C0C0C0",
    iconUnlitOpacity: 1,
    iconLit: ICON_LIT_GOLD,
    iconUnlit: ICON_UNLIT_LIGHT,
    gridBg: CARD_LIGHT.bg,
    gridBorderTop: CARD_LIGHT.borderTop,
    gridShadow: "rgba(204, 162, 102, 0.15)",
    gridPaddingY: 8,
    previewBg: CARD_LIGHT.bg,
    previewBorderTop: CARD_LIGHT.borderTop,
    previewShadow: "rgba(204, 162, 102, 0.15)",
  },
  {
    key: "platinum",
    gradeName: "铂金会员",
    gradeCode: "L3",
    pageBg: "#E5EFFF",
    bgImage: bgPlatinum,
    glowImage: glowPlatinum,
    title: { source: titlePlatinum, left: 33.67, top: 119.33, width: 111.67, height: 25.67 },
    medal: { source: medalPlatinum, left: 182.67, top: 78, width: 176.67, height: 182 },
    reflection: { source: reflectPlatinum, left: 193, top: 185, width: 150, height: 66 },
    reflectionAboveMedal: true,
    navTickColor: "#FFFFFF",
    navTextColor: "#FFFFFF",
    heroLabelColor: "#B8C4E7",
    heroAccumulateColor: "#B8C4E7",
    progressTrack: "rgba(243, 248, 253, 0.1)",
    progressFill: ["#7AA2CB", "#D1E7FD"],
    sectionTitleColor: "#1A2233",
    settingsColor: "rgba(26, 34, 51, 0.54)",
    navTitleColor: "#FFFFFF",
    navRuleColor: "#CCCCCC",
    arrowColor: "rgba(255, 255, 255, 0.4)",
    iconNameColor: "#1A2233",
    iconSubColor: "#667380",
    unlitNameOpacity: 0.25,
    iconLitColor: "#316EEF",
    iconUnlitColor: "#C0C0C0",
    iconUnlitOpacity: 1,
    iconLit: ICON_LIT_PLATINUM,
    iconUnlit: ICON_UNLIT_LIGHT,
    gridBg: CARD_LIGHT.bg,
    gridBorderTop: CARD_LIGHT.borderTop,
    gridShadow: "rgba(102, 153, 204, 0.15)",
    gridPaddingY: 8,
    previewBg: CARD_LIGHT.bg,
    previewBorderTop: CARD_LIGHT.borderTop,
    previewShadow: "rgba(102, 153, 204, 0.15)",
  },
  {
    key: "blue",
    gradeName: "蓝钻会员",
    gradeCode: "L4",
    pageBg: "#050715",
    bgImage: bgBlue,
    glowImage: glowBlue,
    title: { source: titleBlue, left: 33.67, top: 119, width: 111.67, height: 26 },
    medal: { source: medalBlue, left: 188.33, top: 78, width: 157.67, height: 178 },
    reflection: { source: reflectBlue, left: 193, top: 185, width: 150, height: 66 },
    navTickColor: "#FFFFFF",
    navTextColor: "#FFFFFF",
    heroLabelColor: "#9395A6",
    heroAccumulateColor: "#9395A6",
    progressTrack: "rgba(243, 245, 253, 0.1)",
    progressFill: ["#7A95CB", "#D1E0FD"],
    sectionTitleColor: "#E1E9FA",
    settingsColor: "#7F7F80",
    navTitleColor: "#FFFFFF",
    navRuleColor: "#CCCCCC",
    arrowColor: "rgba(255, 255, 255, 0.4)",
    iconNameColor: "#E1E9FA",
    iconSubColor: "#9395A6",
    unlitNameOpacity: 0.3,
    iconLitColor: "#E4EEF8",
    iconUnlitColor: "#FFFFFF",
    iconUnlitOpacity: 0.2,
    iconLit: { base: ["#323759", "#2D3252"], glow: 0.1, border: "rgba(255, 255, 255, 0.12)" },
    iconUnlit: {
      base: ["rgba(255, 255, 255, 0.1)", "rgba(255, 255, 255, 0.05)"],
      glow: 0.05,
      border: "rgba(255, 255, 255, 0.12)",
    },
    gridBg: CARD_DARK.blue.bg,
    gridBorderTop: CARD_DARK.blue.borderTop,
    gridShadow: "rgba(9, 17, 31, 0.15)",
    gridPaddingY: 12,
    previewBg: CARD_DARK.blue.bg,
    previewBorderTop: CARD_DARK.blue.borderTop,
    previewShadow: "rgba(9, 17, 31, 0.15)",
  },
  {
    key: "purple",
    gradeName: "紫钻会员",
    gradeCode: "L5",
    pageBg: "#0B0515",
    bgImage: bgPurple,
    glowImage: glowPurple,
    title: { source: titlePurple, left: 34, top: 119.33, width: 111.33, height: 26 },
    medal: { source: medalPurple, left: 188.33, top: 78, width: 157.67, height: 178 },
    reflection: { source: reflectPurple, left: 193, top: 185, width: 150, height: 66 },
    navTickColor: "#FFFFFF",
    navTextColor: "#FFFFFF",
    heroLabelColor: "#958FA6",
    heroAccumulateColor: "#958FA6",
    progressTrack: "rgba(243, 245, 253, 0.1)",
    progressFill: ["#9793FE", "#F9F3EC"],
    sectionTitleColor: "#D8CEF5",
    settingsColor: "#7F7F80",
    navTitleColor: "#FFFFFF",
    navRuleColor: "#CCCCCC",
    arrowColor: "rgba(255, 255, 255, 0.4)",
    iconNameColor: "#D8CEF5",
    iconSubColor: "#958FA6",
    unlitNameOpacity: 0.3,
    // 设计稿图标为 #F4F0FF → #8887B3 渐变，单色填充取其中间值
    iconLitColor: "#BEBBD9",
    iconUnlitColor: "#FFFFFF",
    iconUnlitOpacity: 0.2,
    iconLit: { base: ["#403759", "#3A3352"], glow: 0.1, border: "rgba(255, 255, 255, 0.12)" },
    iconUnlit: {
      base: ["rgba(255, 255, 255, 0.1)", "rgba(255, 255, 255, 0.05)"],
      glow: 0.05,
      border: "rgba(255, 255, 255, 0.12)",
    },
    gridBg: CARD_DARK.purple.bg,
    gridBorderTop: CARD_DARK.purple.borderTop,
    gridShadow: "rgba(9, 17, 31, 0.15)",
    gridPaddingY: 12,
    previewBg: CARD_DARK.purple.bg,
    previewBorderTop: CARD_DARK.purple.borderTop,
    previewShadow: "rgba(9, 17, 31, 0.15)",
  },
  {
    key: "black",
    gradeName: "黑钻会员",
    gradeCode: "L6",
    pageBg: "#09090A",
    pageBgGradient: ["#101012", "#09090A"],
    bgImage: bgBlack,
    glowImage: glowBlack,
    title: { source: titleBlack, left: 34, top: 119.33, width: 111.33, height: 25.67 },
    medal: { source: medalBlack, left: 187.33, top: 85, width: 159.33, height: 152 },
    navTickColor: "#FFFFFF",
    navTextColor: "#FFFFFF",
    heroLabelColor: "#ADADA6",
    heroAccumulateColor: "#F8DCC7",
    progressTrack: "rgba(243, 245, 253, 0.1)",
    progressFill: ["#EACBAB", "#FFFBF6"],
    sectionTitleColor: "#FAEFE4",
    settingsColor: "#7F7F80",
    navTitleColor: "#FFFFFF",
    navRuleColor: "#CCCCCC",
    arrowColor: "rgba(255, 255, 255, 0.4)",
    iconNameColor: "#FAEFE4",
    iconSubColor: "#80756B",
    unlitNameOpacity: 0.25,
    iconLitColor: "#EBCA9A",
    iconUnlitColor: "#FFFFFF",
    iconUnlitOpacity: 0.2,
    iconLit: { base: ["#594A36", "#4A4134"], glow: 0.25, border: "rgba(238, 177, 130, 0.45)" },
    iconUnlit: {
      base: ["rgba(255, 255, 255, 0.1)", "rgba(255, 255, 255, 0.05)"],
      glow: 0.05,
      border: "rgba(255, 255, 255, 0.12)",
    },
    gridBg: ["#1F1D1A", "#1F1D1A"],
    gridBorderTop: "#453F35",
    gridShadow: "rgba(9, 17, 31, 0.15)",
    gridPaddingY: 12,
    previewBg: ["#1F1D1A", "#1F1D1A"],
    previewBorderTop: "#453F35",
    previewShadow: "rgba(9, 17, 31, 0.15)",
  },
];

MEMBER_PAGE_THEMES.push({
  ...MEMBER_PAGE_THEMES[1],
  key: "silver", gradeName: "白银会员", gradeCode: "L1",
  pageBg: "#EDF1F5",
  bgImage: require("../../../../assets/mine/member/page-bg-silver.png"),
  glowImage: require("../../../../assets/mine/member/page-glow-silver.png"),
  title: { source: require("../../../../assets/mine/member/page-title-silver.png"), left: 32, top: 112, width: 114, height: 40 },
  medal: { source: require("../../../../assets/mine/member/page-medal-silver.png"), left: 193, top: 78, width: 150, height: 150 },
  reflection: undefined, reflectionAboveMedal: false,
  navTickColor: "#0A0A0A", navTextColor: "#0A0A0A", navTitleColor: "#0A0A0A", navRuleColor: "rgba(10, 10, 10, 0.5)", arrowColor: "rgba(0, 0, 0, 0.4)",
  heroLabelColor: "#616A80", heroAccumulateColor: "#616A80", sectionTitleColor: "#1E203B", iconNameColor: "#1E203B", iconSubColor: "#616A80",
  progressTrack: "rgba(243, 247, 253, 0.6)", progressFill: ["#81B1E3", "#406B97"],
  settingsColor: "#7F7F80",
  iconLitColor: "#5D89B3",
  gridBg: ["rgba(255, 255, 255, 0.3)", "rgba(255, 255, 255, 0.5)"],
  previewBg: ["rgba(255, 255, 255, 0.5)", "rgba(255, 255, 255, 0.3)"],
  previewShadow: "rgba(162, 183, 203, 0.15)",
});

export function resolveMemberPageTheme(grade: {
  gradeName: string;
  gradeCode: string;
}): MemberPageTheme | null {
  return (
    MEMBER_PAGE_THEMES.find((theme) => theme.gradeCode === grade.gradeCode)
    ?? MEMBER_PAGE_THEMES.find((theme) => theme.gradeName === grade.gradeName)
    ?? null
  );
}
