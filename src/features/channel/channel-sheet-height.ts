/** 频道大厅底部弹层高度占窗口高度的比例：设计稿画板 375×812、面板高 550（≈67.7%），统一取 68% */
export const CHANNEL_SHEET_HEIGHT_RATIO = 0.68;

/** 频道大厅底部弹层的固定高度：所有弹层等高、随窗口高度等比缩放，不随内容多少变化 */
export function channelSheetHeight(windowHeight: number): number {
  return Math.round(windowHeight * CHANNEL_SHEET_HEIGHT_RATIO);
}
