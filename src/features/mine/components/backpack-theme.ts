// 「我的背包」设计稿色板与尺寸（Figma：移动端-电竞陪玩V1.0，375 宽画布）
export const backpackColors = {
  pageBg: "#F2F2F2",
  card: "#FFFFFF",
  /** 导航与弹窗标题 */
  title: "#0A0A0A",
  /** Gray-11：正文标题 */
  textPrimary: "#0D0D0F",
  /** Gray-10：次要说明 */
  textSecondary: "#656566",
  /** Gray-08：弱提示 */
  textTertiary: "#979799",
  /** Gray-09：导航右侧「道具明细」入口 */
  textEntry: "#7F7F80",
  /** Gray-07：说明文字间的竖分隔线 */
  divider: "#CACACC",
  /** Gray-06：置灰角标、未选中描边 */
  tagDisabled: "#DEDEE0",
  /** Gray-05：次按钮描边 */
  borderLine: "#E9E9EB",
  brand: "#FE1F4C",
  /** 一级蒙层 70% */
  sheetMask: "rgba(0, 0, 0, 0.7)",
  /** 弹窗关闭图标 */
  sheetClose: "#CCCCCC",
} as const;

/** 道具卡 / 弹窗共用的预览区 */
export const backpackSizes = {
  /** 预览区 110×110 */
  preview: 110,
  /** 头像框等方形封面 96×96，在预览区内居中（四周留 7） */
  cover: 96,
  /** 头像框内层的示例头像 72×72 */
  avatar: 72,
  /** 聊天气泡封面 96×52，在预览区内垂直居中（top 29） */
  bubbleWidth: 96,
  bubbleHeight: 52,
  /** 已佩戴徽章与空位 72×72 */
  badge: 72,
  /** 徽章卡内的预览区 80×80，封面 72×72 居中 */
  badgePreview: 80,
} as const;
